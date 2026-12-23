import { stageOperationActive } from "@/state/stage-operation";
import { type Cue, expandSectionCues, type MidiTrigger } from "@/song/performance/chart";
import { midiNow, type SchedulerDegraded } from "@/song/performance/midi-scheduler-client";
import { configuredPedals, usePedalLibrary } from "@/song/performance/pedal-library";
import { canStartRhythm, hasPedalRhythm } from "./rhythm-runtime";
import { TriggerPulses } from "./trigger-pulse";
import { loadStateCues, SentState, switchControllers } from "./load-state";
import { chaseTriggerSet } from "./midi-chase";
import { isPresetMessage } from "./start-preparation";
import { orderForPedal } from "@/song/performance/midi-pedal-order";
import type { Section } from "@/song/performance/sections";
import { useMidiDiagnostics } from "@/song/performance/midi-diagnostics";
import { useMidiConfiguration } from "@/song/performance/midi-configuration";
import { usePedalDrumsCheck } from "@/song/performance/pedal-drums-check";
import {
  BLUETOOTH_PORT_ID,
  chaseTriggers,
  type MidiOutput,
  type PanicContext,
  portIsDead,
  REARMED_STATUS,
  OTHER_DEVICE_STATUS,
  RECONNECT_CHECK_STATUS,
  RECONNECTED_STATUS,
  SLEPT_STATUS,
  type SessionCore,
  type SessionState,
} from "./session-core";

// Output queues outlive a song session during playlist handovers; their controller state must too.
const rc10rPulses = new TriggerPulses();

/** How far ahead of a cue its message may already have gone out (s). */
const RHYTHM_SENT_AHEAD_S = 0.5;

const TRANSPORT_STOP = { bytes: [252], label: "Transport Stop" };

/** MIDI output: arming, sending, panic, the song's triggers and opening system MIDI. */
export class SessionOutput {
  constructor(private readonly core: SessionCore) {}

  /** Stop and end messages waiting for the effects that the stop caused to finish (see `sendTriggers`). */
  private heldTriggers: { bytes: number[]; kind: MidiTrigger }[] = [];
  private clearedOutput: MidiOutput | undefined;
  private tempoMsb = new Map<number, number>();
  private noteChannels = new Set<number>();
  private expandedCues: { cues: Cue[]; sections: Section[]; value: Cue[] } | null = null;

  /**
   * The cues the scheduler and the state chase use: the chart's cues, with each section cue turned into timed cues at the start of the sections
   * it names. The same array while neither the cues nor the sections change, and the chart's own array when it has no section cues, so a chart
   * without them behaves exactly as before.
   */
  playCues(s: Pick<SessionState, "cues" | "sections">): Cue[] {
    const cached = this.expandedCues;
    if (cached && cached.cues === s.cues && cached.sections === s.sections) return cached.value;
    const value = expandSectionCues(s.cues, s.sections);
    this.expandedCues = { cues: s.cues, sections: s.sections, value };
    return value;
  }

  private sentState = new SentState();
  /** Cleanup that a cable pulled mid-song kept from the pedal, by the output it is for. It goes out when cues reach that pedal again. */
  private owed: { output: string; messages: { bytes: number[]; label: string }[] } | null = null;

  private sendCleanup(output: MidiOutput, messages: readonly { bytes: number[]; label: string }[]): void {
    for (const { bytes, label } of messages) {
      output.send(bytes);
      this.recordQueued(bytes, undefined, label);
    }
  }

  private payCleanup(): void {
    const { owed } = this;
    const output = this.core.output;
    if (!owed || !output || output.state !== "connected") return;
    this.owed = null;
    if (owed.output !== outputIdentity(this.core.state.portId, output)) return;
    try {
      this.sendCleanup(output, owed.messages);
    } catch (e) {
      useMidiDiagnostics.getState().fault(String(e));
    }
  }

  /**
   * The state the song's On load commands set, as cues before its start for the chase, and the messages of it that still stand on the pedals,
   * which a start leaves out (see load-state.ts).
   */
  loadState(s: Pick<SessionState, "cues">): { cues: Cue[]; standing: number[][] } {
    const cues = loadStateCues(s.cues, chaseTriggerSet(chaseTriggers()));
    const messages = cues.flatMap((cue) => cue.messages);
    // A channel's bank and program are one recall, so it goes out whole or not at all.
    const recalled = new Set(messages.filter((bytes) => isPresetMessage(bytes) && this.sentState.replaced(bytes)).map((bytes) => bytes[0] & 15));
    return { cues, standing: messages.filter((bytes) => (isPresetMessage(bytes) ? !recalled.has(bytes[0] & 15) : !this.sentState.replaced(bytes))) };
  }

  /** The messages of the song's triggers of one kind, in chart order. */
  triggerBytes(kind: MidiTrigger): number[][] {
    return this.core.state.cues.filter((cue) => cue.trigger === kind).flatMap((cue) => cue.messages);
  }

  /**
   * Sends the song's `{midi@…}` messages of one kind, once each. Nothing is sent unless the session is armed, and a failed send is reported
   * rather than thrown, because a trigger must never stop the transport.
   *
   * A stop or end is sent only after the batch that caused it has run its effects. That stop clears the output, and the transport's cleanup
   * clears it again, which would drop a message still waiting in a Bluetooth buffer. So while a batch is open or its effects are running,
   * these messages are held and sent by `flush`, once the effects are done.
   */
  sendTriggers(kind: MidiTrigger, cues: Cue[] = this.core.state.cues): void {
    if (!this.core.armed) return;
    try {
      const messages = orderForPedal(
        cues.filter((cue) => cue.trigger === kind).flatMap((cue) => cue.messages),
        this.core.state.tempoChannel,
        (bytes) => bytes,
      );
      if ((kind === "stop" || kind === "end") && (this.core.batchDepth > 0 || this.core.flushing)) {
        for (const bytes of messages) this.heldTriggers.push({ bytes, kind });
        return;
      }
      for (const bytes of messages) this.sendPerformance(bytes, undefined, `Song ${kind} trigger`);
    } catch (e) {
      this.core.fail(e);
    }
  }

  /** Sends the stop and end messages held by `sendTriggers`, in the order they were queued. */
  sendHeldTriggers(): void {
    while (this.heldTriggers.length) {
      const { bytes, kind } = this.heldTriggers.shift()!;
      try {
        this.sendPerformance(bytes, undefined, `Song ${kind} trigger`);
      } catch (e) {
        this.core.fail(e);
      }
    }
  }

  context(): PanicContext {
    return { output: this.core.output, armed: this.core.armed, clock: this.core.state.clock };
  }

  /** Arms or disarms this session only. Faults and output changes use it, so they leave the remembered preference alone. */
  setArmed = (value: boolean) => {
    if (!value) this.core.chaseSkipAt = null;
    if (value && this.core.state.rehearsal) return;
    if (this.core.playPending && this.core.state.preparing) this.core.pause();
    const wasPlaying = this.core.state.playing && hasPedalRhythm(this.core.state.cues);
    // Before the first rhythm cue the pedal was never started. The scheduler sends ahead, so a cue just ahead counts as sent.
    const pedalStarted = wasPlaying && !canStartRhythm(this.core.state.cues, (this.core.state.player?.position ?? 0) + RHYTHM_SENT_AHEAD_S);
    this.core.set({ armedOutput: value ? (this.core.output ?? null) : null, armedByPreference: false });
    if (wasPlaying) {
      this.core.pause();
      this.core.set({ rhythmRestart: true });
      // Disarmed before the pause, so no Stop reached the pedal: its drums may still be playing (spec 214).
      if (!value && pedalStarted) usePedalDrumsCheck.getState().mark();
    }
    // Cues drive the pedal again, so the next Play starts or stops it on purpose.
    if (value && this.core.armed) {
      usePedalDrumsCheck.getState().clear();
      this.payCleanup();
    }
  };

  /** The Send cues choice: arms or disarms, and remembers it for the selected output so later songs and sessions follow. */
  sendCues = (on: boolean) => {
    const { portId } = this.core.state;
    useMidiConfiguration.getState().update({ sendCues: { on, outputId: on ? portId : "" } });
    // The performer's own choice settles a reconnect notice, and turning cues on sends the song's load triggers again (spec 215).
    if (this.core.state.reconnected) this.core.set({ reconnected: null });
    if (on) this.core.loadSent = null;
    // Send cues brings the pedals up to date, so an earlier "Send from the next cue" no longer holds.
    this.core.chaseSkipAt = null;
    // The pedal still hears us, so its drums get their Stop before the cues go off. A lost cable can't do that (see pedal-drums-check.ts).
    if (!on && this.core.state.playing && this.core.armed && !portIsDead(this.core.output) && hasPedalRhythm(this.core.state.cues)) {
      this.core.pause();
      this.core.set({ rhythmRestart: true });
    }
    this.setArmed(on);
  };

  /** The explicit stop: disarms and turns the remembered preference off. */
  disarm = () => {
    if (hasPedalRhythm(this.core.state.cues)) this.core.pause();
    this.sendCues(false);
  };

  /** Whether the Send cues preference was turned on for this port. */
  rememberedFor(portId: string): boolean {
    const { on, outputId } = useMidiConfiguration.getState().sendCues;
    return on && outputId !== "" && outputId === portId;
  }

  /** Arms the selected output when the preference is on for it and it is connected. Returns whether it armed. */
  armRemembered(): boolean {
    // After a sleep that paused a song, cues stay off until the performer turns them on (spec 217).
    if (this.core.state.rehearsal || this.core.state.slept) return false;
    const output = this.core.output;
    if (!output || output.state !== "connected" || !this.rememberedFor(this.core.state.portId)) return false;
    this.core.set({ armedOutput: output, armedByPreference: true });
    this.payCleanup();
    return true;
  }

  /** Whether a song is playing, about to start, or paused part-way through: a reconnect then is not the start of a song. */
  songUnderWay(): boolean {
    const { playing, starting, player } = this.core.state;
    if (playing || starting || this.core.playPending) return true;
    return !!player && player.position > player.start + 0.05;
  }

  /**
   * The output Send cues was on for came back (spec 215). Reconnecting is not a new load: with a song under way cues stay off and the
   * notice offers to send from the next cue, and a different Bluetooth device is never armed unasked. A Panic or Send cues off since then
   * has turned the preference off, so nothing arms. Returns whether it armed.
   */
  rearmAfterReconnect(device: string, { sameDevice, midSong }: { sameDevice: boolean; midSong: boolean }): boolean {
    const { portId, rehearsal, slept, cues, armedOutput } = this.core.state;
    if (rehearsal || slept || !this.rememberedFor(portId)) return false;
    const output = this.core.output;
    if (!output || output.state !== "connected") return false;
    // MIDI was opened again and gave back the port that is armed: nothing went away, so there is nothing to ask.
    if (armedOutput === output) return true;
    if (midSong) {
      this.core.set({ reconnected: { device, pedalDrums: hasPedalRhythm(cues) }, midiStatus: RECONNECT_CHECK_STATUS });
      return false;
    }
    if (!sameDevice) {
      this.core.set({ midiStatus: OTHER_DEVICE_STATUS(device) });
      return false;
    }
    return this.armRemembered();
  }

  /**
   * The performer's one deliberate choice after a mid-song reconnect: arm again and send from the next cue. The scheduler that starts at
   * this point sends no chase of the earlier patch and controllers, and the song's load triggers count as sent, so nothing is recalled.
   */
  sendCuesAfterReconnect = () => {
    if (!this.core.state.reconnected) return;
    this.core.set({ reconnected: null });
    const output = this.core.output;
    const player = this.core.state.player;
    if (!output || output.state !== "connected" || !this.rememberedFor(this.core.state.portId)) {
      this.core.set({ midiStatus: "The MIDI output is not connected. Check the pedal, then turn Send cues on." });
      return;
    }
    if (player) {
      this.core.loadSent = { player, output: outputIdentity(this.core.state.portId, output) };
      this.core.chaseSkipAt = player.position;
    }
    this.setArmed(true);
    this.core.set({ midiStatus: REARMED_STATUS });
  };

  /** Stops the scheduler and releases anything this session started. A second call for one stop does nothing. */
  panic = (context: PanicContext = this.context()) => {
    this.core.invalidatePreparation();
    this.core.startPosition = null;
    this.core.openingPrepared = undefined;
    this.core.scheduler?.stop();
    this.core.scheduler = null;
    const { output, armed, clock } = context;
    if (stageOperationActive() || !output || this.clearedOutput === output) return;
    // Pause handlers and lifecycle cleanup can both run for one stop.
    // A second clear would cancel the BLE note releases queued by the first.
    this.clearedOutput = output;
    this.core.clearQueuedRig();
    try {
      (output as { clear?: () => void }).clear?.();
      // A pause between a switch's press and its release would leave the pedal holding it for as long as the song stands.
      const held = this.sentState.cleared(performance.now(), switchControllers(this.playCues(this.core.state)));
      const cleanup = [
        ...held.filter((bytes) => !this.isRc10rTrigger(bytes)).map((bytes) => ({ bytes, label: "Switch release" })),
        // CC64 is sustain on synths but looper Stop on the GP-150 / GP-180. Release only
        // channels where this session actually queued note messages.
        ...[...this.noteChannels].flatMap((ch) => [
          { bytes: [176 + ch, 64, 0], label: "Note cleanup" },
          { bytes: [176 + ch, 123, 0], label: "Note cleanup" },
        ]),
      ];
      if (!armed || output.state !== "connected") {
        // A second stop has nothing new to add: the first one already noted what was left on.
        const messages = [...cleanup, ...(clock ? [TRANSPORT_STOP] : [])];
        if (armed && messages.length) this.owed = { output: outputIdentity(this.core.state.portId, output), messages };
        this.noteChannels.clear();
        return;
      }
      for (const release of rc10rPulses.releasesAfterClear(output, performance.now())) {
        output.send(release.bytes, release.timestamp);
        this.recordQueued(release.bytes, release.timestamp, "RC-10R control release");
      }
      this.sendCleanup(output, cleanup);
      this.noteChannels.clear();
      if (clock && this.core.stoppedOn !== output) {
        this.sendCleanup(output, [TRANSPORT_STOP]);
        this.core.stoppedOn = output;
      }
    } catch (e) {
      useMidiDiagnostics.getState().fault(String(e));
      this.core.fail(e);
    }
  };

  private recordQueued(bytes: number[], timestamp?: number, label = "Manual / transport") {
    // Whatever leaves the app may come back in through a THRU input, and must not be taken for a press. A scheduled message is
    // timed from its wire time, not from when it was queued, since USB cues are queued up to a second ahead.
    this.core.remote.echo.record(bytes, timestamp ?? performance.now());
    if (bytes[0] === 0xb0 + this.core.state.tempoChannel - 1 && bytes.length === 3) {
      if (bytes[1] === 73) this.tempoMsb.set(bytes[0], bytes[2]);
      if (bytes[1] === 74 && this.tempoMsb.has(bytes[0]))
        this.core.set({
          lastTempo: {
            bpm: this.tempoMsb.get(bytes[0])! * 128 + bytes[2],
            channel: this.core.state.tempoChannel,
            output: this.core.output?.name ?? "MIDI output",
          },
        });
    }
    const queued = midiNow(),
      intended = (timestamp ?? performance.now()) + performance.timeOrigin;
    useMidiDiagnostics.getState().record({ label, intended, queued, lateMs: Math.max(0, queued - intended), bytes });
  }

  sendPerformance = (bytes: number[], timestamp?: number, label = "Manual / transport") => {
    if (this.core.state.rehearsal) return;
    if (stageOperationActive()) return;
    if (!this.core.playPending) this.core.invalidatePreparation();
    this.clearedOutput = undefined;
    if (this.core.state.armedOutput && portIsDead(this.core.output)) {
      this.deadOutput("MIDI output is no longer connected. Cues disarmed.");
      return;
    }
    try {
      if (this.core.output && this.isRc10rTrigger(bytes)) timestamp = rc10rPulses.timestamp(this.core.output, bytes, timestamp, performance.now());
      this.core.output?.send(bytes, timestamp);
    } catch (e) {
      this.deadOutput(`MIDI send failed: ${e instanceof Error ? e.message : String(e)}. Cues disarmed.`);
      return;
    }
    if (this.core.output) this.core.observeRig(bytes, false, timestamp);
    this.sentState.note(bytes, timestamp ?? performance.now());
    this.recordQueued(bytes, timestamp, label);
    if ((bytes[0] & 240) === 144 || (bytes[0] & 240) === 128) this.noteChannels.add(bytes[0] & 15);
  };

  private isRc10rTrigger(bytes: number[]): boolean {
    if (bytes.length !== 3 || (bytes[0] & 240) !== 176 || ![0, 127].includes(bytes[2])) return false;
    const channel = (bytes[0] & 15) + 1;
    const pedal = configuredPedals(usePedalLibrary.getState()).find((entry) => entry.name === "BOSS RC-10R");
    return (
      !!pedal?.triggers.some(([ch, cc]) => ch === channel && cc === bytes[1]) ||
      this.core.state.cues.some((cue) => cue.managed === "rhythm" && cue.messages.some((message) => message[0] === bytes[0] && message[1] === bytes[1]))
    );
  }

  /** Disarms because the output can no longer take messages. Armed cues are never dropped without a visible fault. */
  deadOutput(message: string): void {
    useMidiDiagnostics.getState().fault(message);
    this.core.clearQueuedRig();
    this.core.batch(() => {
      this.setArmed(false);
      if (hasPedalRhythm(this.core.state.cues)) {
        this.core.pause();
        this.core.set({ rhythmRestart: true });
      }
      this.core.fail(message);
    });
  }

  degraded = (event: SchedulerDegraded) => {
    const diagnostics = useMidiDiagnostics.getState(),
      now = midiNow();
    if (event.resynced) diagnostics.resync();
    if (event.dropped.length)
      diagnostics.drop(event.dropped.map((m) => ({ label: m.label, intended: m.due, queued: now, lateMs: Math.max(0, now - m.due), bytes: m.bytes })));
    // Events from one stall arrive separately (resync, then drops); show them as one notice.
    const n = this.core.state.lateNotice;
    const recent = n !== null && now - n.at < 2000;
    this.core.set({
      lateNotice: {
        dropped: (recent ? n.dropped : 0) + event.dropped.length,
        position: event.position,
        resynced: (recent && n.resynced) || event.resynced,
        at: now,
      },
    });
  };

  /** Enable USB / system MIDI. Always asks for a fresh access, so a port re-enumerated since then is the object sent to. */
  connectMidi = () => this.openMidi();

  /**
   * After sleep the ports from before are stale, so the system's ports are requested again. A warm scheduler worker from before the sleep
   * is dropped too, so Play builds a fresh one.
   */
  resumeMidi = () => {
    if (this.core.prepared) {
      this.core.prepared.cancel();
      this.core.prepared = null;
    }
    if (this.core.state.access) void this.openMidi();
  };

  async openMidi(): Promise<void> {
    // Read before the request: the armed output is compared with the new one once access is replaced.
    const wasArmed = !!this.core.state.armedOutput;
    this.core.set({ midiStatus: "Opening USB / system MIDI…" });
    try {
      const next = await navigator.requestMIDIAccess({ sysex: true });
      const connectedOutputs = [...next.outputs.values()].filter((p) => p.state === "connected");
      const { portId } = this.core.state;
      const remembered = portId !== BLUETOOTH_PORT_ID && next.outputs.get(portId)?.state === "connected";
      if (portId !== BLUETOOTH_PORT_ID) this.core.portLost = !remembered;
      let midiStatus = connectedOutputs.length
        ? `USB / system MIDI ready: ${connectedOutputs.map((p) => p.name || p.id).join(", ")}. Select an output and enable Send cues.`
        : "USB / system MIDI is enabled, but no outputs are available. Connect the pedal and close other MIDI apps, then try again.";
      if (wasArmed && remembered) midiStatus = RECONNECTED_STATUS;
      else if (this.core.state.slept?.cuesWereOn && remembered) midiStatus = SLEPT_STATUS;
      else if (wasArmed) useMidiDiagnostics.getState().fault("System MIDI output disconnected. Cues disarmed.");
      this.core.batch(() => {
        this.core.set({ access: next, midiStatus });
        const device = next.outputs.get(portId)?.name || portId;
        if (remembered && this.rearmAfterReconnect(device, { sameDevice: true, midSong: this.songUnderWay() }))
          this.core.set({ midiStatus: REARMED_STATUS });
      });
    } catch (e) {
      this.core.set({ midiStatus: "USB / system MIDI could not be opened." });
      this.core.fail(e);
    }
  }
}

/**
 * What identifies the device an output reaches, for the load-trigger record: the port ID for USB, the Bluetooth device's own ID for a
 * Bluetooth link (one port ID serves every Bluetooth device).
 */
export function outputIdentity(portId: string, output: MidiOutput | null | undefined): string {
  const device = (output as { device?: { id?: string } } | null | undefined)?.device;
  return device?.id ? `bluetooth:${device.id}` : portId;
}
