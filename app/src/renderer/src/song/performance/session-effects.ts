import { rigTempoLoadKey } from "./rig-tempo";
import { readCueDelay } from "@/song/audio/loopback-delay";
import { useOutputSettings } from "@/song/audio/output-settings";
import { CLOCK_PPQN } from "./beat-clock";
import { StemPlayer } from "@/song/stems/player";
import { useSongLibrary } from "@/song/library";
import { setStageBusy } from "@/state/stage-activity";
import { startPlaybackClock } from "@/song/performance/playback-clock";
import { midiNow, prepareMidiScheduler, startMidiScheduler } from "@/song/performance/midi-scheduler-client";
import { hasPedalRhythm, rhythmMemory, rhythmMemoryKey } from "./rhythm-runtime";
import { BLUETOOTH_LOOKAHEAD, SYSTEM_LOOKAHEAD } from "@/song/performance/midi-scheduler";
import { timecodeOffsetFrames } from "@/song/performance/timecode";
import { useMidiDiagnostics } from "@/song/performance/midi-diagnostics";
import { rememberedPort } from "@/song/performance/midi-configuration";
import {
  CHASE_SKIP_SECONDS,
  BLUETOOTH_PORT_ID,
  chaseTriggers,
  type Effect,
  portIsDead,
  REARMED_STATUS,
  RECONNECTED_STATUS,
  selectArmed,
  selectOutput,
  type SessionCore,
  type SessionState,
} from "./session-core";
import { outputIdentity } from "./session-output";

/** How often the session checks whether the next playlist song can be chained onto this one */
const CHAIN_CHECK_MS = 250;

/** How often the place in the song is kept for a renderer crash while it plays (spec 120). */
const RESUME_SAVE_MS = 2000;

/** The effects the session runs when its state changes, and the MIDI scheduler effect. */
export class SessionEffects {
  constructor(private readonly core: SessionCore) {}

  /** The Bluetooth device Send cues last reached, so a different device that connects is never armed unasked (spec 215). */
  private lastBluetoothDevice: string | null = null;
  private loadedRhythmKey = "";
  private loadedRigTempo = "";

  createEffects(): Effect[] {
    return [
      this.stageBusyEffect(),
      this.saveResumeEffect(),
      this.autoplayLoadedEffect(),
      this.playlistAutoplayEffect(),
      this.chainNextEffect(),
      this.stopWithPlaylistEffect(),
      this.carryMidiEffect(),
      this.transportEffect(),
      this.warmSchedulerEffect(),
      this.displayClockEffect(),
      this.sectionTicksEffect(),
      this.loadTriggersEffect(),
      this.schedulerEffect(),
      this.usbPortsEffect(),
      this.restorePortsEffect(),
      this.bluetoothLostEffect(),
      this.armingFollowsOutputEffect(),
      this.remoteInputEffect(),
    ];
  }

  /**
   * While a song plays or prepares, or a playlist runs between its songs, the editor leaves the pedal alone (see state/stage-activity.ts).
   */
  private stageBusyEffect(): Effect {
    return {
      deps: (s) => [s.playing, s.starting, s.preparing !== null, s.playlistPlaying],
      run: (s) => setStageBusy(s.playing || s.starting || s.preparing !== null || s.playlistPlaying, this.core),
    };
  }

  /** The place in the song is kept every two seconds while it plays, and at once when a song loads, plays or pauses. */
  private saveResumeEffect(): Effect {
    return {
      deps: (s) => [s.playing, s.player],
      run: (s) => {
        if (!s.player) return;
        this.core.saveResume();
        if (!s.playing) return;
        const timer = setInterval(this.core.saveResume, RESUME_SAVE_MS);
        return () => clearInterval(timer);
      },
    };
  }

  /** A song a MIDI trigger loaded starts once its player is ready and the library is no longer loading. */
  private autoplayLoadedEffect(): Effect {
    return {
      deps: (s) => [s.player, s.busy],
      run: (s) => {
        if (!this.core.autoplayPending || !s.player || s.busy) return;
        this.core.autoplayPending = false;
        void this.core.play();
      },
    };
  }

  /** A playlist song starts itself once it is the current one and nothing is loading, unless its entry asks to wait for Play. */
  private playlistAutoplayEffect(): Effect {
    return {
      deps: (s) => [s.player, s.queued, s.playlistPlaying, s.busy],
      run: (s) => {
        if (!s.queued || !s.playlistPlaying || s.busy || !s.player) return;
        const library = useSongLibrary.getState();
        if (library.queueOverrides[library.position]?.autoplay === false) return;
        // A song that could not be prepared ahead waits for Play (spec 220).
        if (library.needsStart?.position === library.position && library.needsStart.id === library.queue[library.position]) return;
        if (s.parseError) {
          this.core.fail(s.parseError);
          useSongLibrary.getState().pausePlaylist();
          return;
        }
        void this.core.play();
      },
    };
  }

  /** Chains the next playlist song onto this one once its join is close, so that the two play on one clock. */
  private chainNextEffect(): Effect {
    return {
      deps: (s) => [s.player, s.playing, s.queued, s.playlistPlaying],
      run: (s) => {
        if (!s.playing || !s.player || !s.queued || !s.playlistPlaying) return;
        const timer = setInterval(() => this.core.planNext(), CHAIN_CHECK_MS);
        return () => clearInterval(timer);
      },
    };
  }

  /** Stopping the playlist from elsewhere stops this song. */
  private stopWithPlaylistEffect(): Effect {
    return {
      deps: (s) => [s.playlistPlaying],
      run: (s) => {
        if (!s.playlistPlaying && s.player?.isPlaying && s.queued) {
          this.core.cancelPendingStart();
          this.core.dropSectionPlan();
          this.core.dropChained();
          s.player.pause();
          this.core.set({ playing: false });
          this.core.panic();
          this.core.sendTriggers("stop");
        }
      },
    };
  }

  /**
   * Carry the MIDI to the next song: the access, output and input to any song loaded next, and arming only while a playlist plays,
   * so a stopped playlist cannot leave an armed flag that re-arms a later join.
   */
  private carryMidiEffect(): Effect {
    return {
      deps: (s) => [s.queued, s.playlistPlaying, s.busy, s.access, s.portId, s.inputId, selectArmed(s), selectOutput(s)],
      run: (s) => {
        if (s.busy) return;
        useSongLibrary
          .getState()
          .rememberMidi({ access: s.access, portId: s.portId, inputId: s.inputId, armed: selectArmed(s) && s.playlistPlaying, output: selectOutput(s) });
      },
    };
  }

  /**
   * Transport lifecycle is separate from tempo-dependent scheduling.
   * A song that joins a set already running sends no Start: the set's Start went out with its first song.
   * A delayed start sends its Start or Continue when the audio begins, after the chase.
   * A song handed over stays on the set's transport, so leaving this session does not stop it.
   */
  private transportEffect(): Effect {
    return {
      deps: (s) => [s.playing, selectArmed(s), selectOutput(s), s.clock],
      run: (s) => {
        if (!s.playing) return;
        const context = this.core.context();
        const joined = this.core.joining;
        this.core.joining = false;
        const at = this.core.transportAt;
        this.core.transportAt = null;
        if (context.armed && s.clock && !s.timecode.enabled && !joined) {
          try {
            this.core.stoppedOn = undefined;
            this.core.sendPerformance([(s.player?.position ?? 0) < 0.05 ? 250 : 251], at === null ? undefined : at - performance.timeOrigin);
          } catch (e) {
            this.core.fail(e);
            this.core.setArmed(false);
          }
        }
        return () => {
          if (!this.core.passing) this.core.panic(this.core.endingIntoSet ? { ...context, clock: false } : context);
        };
      },
    };
  }

  /** Warm the scheduler worker while armed and stopped, so Play does not wait for it. */
  private warmSchedulerEffect(): Effect {
    return {
      deps: (s) => [selectArmed(s), s.playing, s.player, selectOutput(s)],
      run: (s) => {
        if (!selectArmed(s) || s.playing || !s.player) return;
        try {
          const warm = this.core.prepared ?? prepareMidiScheduler();
          this.core.prepared = warm;
          return () => {
            if (this.core.prepared === warm) {
              warm.cancel();
              this.core.prepared = null;
            }
          };
        } catch (e) {
          useMidiDiagnostics.getState().fault(String(e));
          this.core.setArmed(false);
          this.core.fail(e);
        }
      },
    };
  }

  /** Mirror the audio position into the display clock. */
  private displayClockEffect(): Effect {
    return {
      deps: (s) => [s.playing, s.player],
      run: (s) => {
        const player = s.player;
        if (!s.playing || !player) return;
        return startPlaybackClock(() => player.position);
      },
    };
  }

  /** Section boundaries: decided ahead and carried out on the audio clock while the song plays. */
  private sectionTicksEffect(): Effect {
    return {
      deps: (s) => [s.playing, s.player],
      run: (s) => {
        if (!s.playing || !s.player) return;
        const timer = setInterval(this.core.tickSections, 50);
        return () => clearInterval(timer);
      },
    };
  }

  /**
   * A song's load triggers go out when it is loaded while armed, and when the performer turns Send cues on for it. An output that comes
   * back after a loss is not a new load (spec 215): the same song on the same device does not get them again. Another device does.
   */
  private loadTriggersEffect(): Effect {
    return {
      deps: (s) => [selectArmed(s), s.player, rhythmMemoryKey(s.cues), rigTempoLoadKey(s.cues)],
      run: (s) => {
        if (!selectArmed(s) || !s.player) return;
        const key = rhythmMemoryKey(s.cues);
        const rigTempo = rigTempoLoadKey(s.cues);
        const output = outputIdentity(s.portId, s.armedOutput);
        const sent = this.core.loadSent;
        if (sent && sent.player === s.player && sent.output === output) {
          if (this.loadedRhythmKey !== key && !s.playing)
            for (const bytes of rhythmMemory(s.cues)) this.core.sendPerformance(bytes, undefined, "RC-10R memory preparation");
          if (this.loadedRigTempo !== rigTempo && !s.playing)
            for (const cue of s.cues.filter((cue) => cue.rigTempo))
              for (const bytes of cue.messages) this.core.sendPerformance(bytes, undefined, "Rig tempo: TimeLine");
        } else {
          this.core.loadSent = { player: s.player, output };
          this.core.sendTriggers("load", s.cues);
        }
        this.loadedRhythmKey = key;
        this.loadedRigTempo = rigTempo;
      },
    };
  }

  /** The MIDI scheduler itself. */
  private schedulerEffect(): Effect {
    return {
      deps: (s) => [s.playing, s.player, selectArmed(s), selectOutput(s), s.clock, s.bpm, this.core.playCues(s), s.timecode, s.clockGrid, s.rhythmTempo],
      run: (s) => this.runScheduler(s),
    };
  }

  /**
   * A USB output that goes away disarms the session. The same port id re-enumerated as a new object is the same device:
   * it disarms without a fault, since the cues were never sent to the new object.
   * The remembered port is back: take it up again, so Enable and arming work from the new object. Opening arms it too
   * when Send cues is on for it. A port that goes away while Send cues is on is marked lost even if a fault had disarmed it.
   */
  private usbPortsEffect(): Effect {
    return {
      deps: (s) => [s.access, s.portId, s.armedOutput],
      run: (s) => {
        const access = s.access;
        if (!access) return;
        const update = () => {
          const { portId, armedOutput } = this.core.state;
          this.core.set({ portsVersion: this.core.state.portsVersion + 1 });
          if (portId === BLUETOOTH_PORT_ID) return;
          const current = access.outputs.get(portId);
          if (!armedOutput) {
            if (current?.state !== "connected" && this.core.rememberedFor(portId)) this.core.portLost = true;
            if (this.core.portLost && current?.state === "connected") void this.core.openMidi();
            return;
          }
          if (current === armedOutput && current.state === "connected") return;
          if (current?.state === "connected") {
            // Read before disarming: a song with pedal drums pauses when it disarms, and is still part-way through.
            const midSong = this.core.songUnderWay();
            this.core.setArmed(false);
            const rearmed = this.core.rearmAfterReconnect(current.name || portId, { sameDevice: true, midSong });
            if (!this.core.state.reconnected) this.core.set({ midiStatus: rearmed ? REARMED_STATUS : RECONNECTED_STATUS });
            return;
          }
          useMidiDiagnostics.getState().fault("System MIDI output disconnected. Cues disarmed.");
          this.core.portLost = true;
          this.core.setArmed(false);
        };
        access.addEventListener("statechange", update);
        return () => access.removeEventListener("statechange", update);
      },
    };
  }

  /** Restore remembered ports when they appear. */
  private restorePortsEffect(): Effect {
    return {
      deps: (s) => [s.access, s.portsVersion],
      run: (s) => {
        const access = s.access;
        if (!access) return;
        if (!access.outputs.get(s.portId) && s.savedOutput?.transport === "system") {
          const saved = rememberedPort([...access.outputs.values()], s.savedOutput);
          if (saved) this.core.setPortId(saved.id);
        }
        if (!s.inputId && s.savedInput?.transport === "system") {
          const saved = rememberedPort([...access.inputs.values()], s.savedInput);
          if (saved) this.core.setInputId(saved.id);
        }
      },
    };
  }

  /**
   * A replaced or lost Bluetooth connection disarms. This runs before the generic check below so the fault is reported.
   * A new Bluetooth connection for the remembered output is the same pedal coming back.
   */
  private bluetoothLostEffect(): Effect {
    return {
      deps: (s) => [s.bluetooth, s.portId, s.armedOutput],
      run: (s) => {
        if (this.core.previousBluetooth !== s.bluetooth && s.portId === BLUETOOTH_PORT_ID) {
          if (s.armedOutput && s.armedOutput === this.core.previousBluetooth)
            useMidiDiagnostics.getState().fault("Bluetooth output disconnected or replaced. Cues disarmed.");
          const midSong = this.core.songUnderWay();
          this.core.setArmed(false);
          const device = s.bluetooth ? (s.bluetooth.device?.id ?? s.bluetooth.name) : null;
          if (s.bluetooth && device) {
            const sameDevice = this.lastBluetoothDevice === null || this.lastBluetoothDevice === device;
            if (this.core.rearmAfterReconnect(s.bluetooth.name, { sameDevice, midSong })) this.core.set({ midiStatus: REARMED_STATUS });
          }
        }
        if (s.bluetooth && s.armedOutput === s.bluetooth) this.lastBluetoothDevice = s.bluetooth.device?.id ?? s.bluetooth.name;
        this.core.previousBluetooth = s.bluetooth;
      },
    };
  }

  /** Arming never survives a change of output object. */
  private armingFollowsOutputEffect(): Effect {
    return {
      deps: (s) => [s.armedOutput, selectOutput(s)],
      run: (s) => {
        if (s.armedOutput && s.armedOutput !== selectOutput(s)) this.core.setArmed(false);
      },
    };
  }

  /** Remote input: the selected input's messages run the bindings, or are learned while Learn is open. */
  private remoteInputEffect(): Effect {
    return {
      deps: (s) => [s.access, s.inputId, s.bluetooth],
      run: (s) => {
        if (s.inputId === BLUETOOTH_PORT_ID) return s.bluetooth?.subscribe(this.core.receiveMidi);
        const input = s.access?.inputs.get(s.inputId);
        if (!input) return;
        const handler = (e: MIDIMessageEvent) => {
          if (e.data) this.core.receiveMidi(e.data);
        };
        input.addEventListener("midimessage", handler);
        return () => input.removeEventListener("midimessage", handler);
      },
    };
  }

  private runScheduler(s: SessionState): void | (() => void) {
    const player = s.player;
    if (!s.playing || !player) return;
    const output = selectOutput(s);
    if (!this.core.armed || output?.state !== "connected") {
      // Armed, but the port went away: a silent stop would look like cues that never sounded.
      if (s.armedOutput && portIsDead(output)) this.core.deadOutput("MIDI output is no longer connected. Cues disarmed.");
      this.core.startPosition = null;
      this.core.startTempo = null;
      this.core.startPlay = null;
      this.core.terminateWorker();
      return;
    }
    const context = this.core.context();
    const fault = (message: string) => {
      useMidiDiagnostics.getState().fault(message);
      this.core.batch(() => {
        if (hasPedalRhythm(this.core.state.cues)) this.core.pause();
        else this.core.panic(context);
        this.core.setArmed(false);
        this.core.fail(message);
        if (this.core.state.queued) useSongLibrary.getState().rememberMidi(null);
      });
    };
    this.core.set({ lateNotice: null });
    try {
      // One matched (position, clock time) pair from the audio output (spec 186), not two reads at different moments.
      const start = checkpointOf(player);
      const position = start.position;
      // Select opening cues from the requested offset, not a later render.
      // Keep the live audio clock as the origin so overdue starts still fault.
      const cuePosition = this.core.startPosition ?? position;
      this.core.startPosition = null;
      // After a mid-song reconnect the performer chose to send from the next cue: this start recalls nothing (spec 215). A seek since then
      // moved the song, so a start somewhere else chases as usual.
      const skipChase = this.core.chaseSkipAt !== null && Math.abs(this.core.chaseSkipAt - cuePosition) < CHASE_SKIP_SECONDS;
      this.core.chaseSkipAt = null;
      const rate = player.playbackRate;
      const origin = start.at - (position * 1000) / rate;
      // The audio leaves the interface later than the audio clock reads, so scheduled cues wait by the measured output delay (see
      // loopback-delay.ts) to reach the pedals with the beat that is heard. Zero until the delay is measured or set.
      // Each audio output has its own delay (spec 186); the one the songs play on now applies.
      const cueDelay = readCueDelay(globalThis.localStorage ?? null, useOutputSettings.getState().config.label);
      const playTriggers = this.core.startPlay ?? [];
      this.core.startPlay = null;
      // Timecode replaces app clock: a receiver gets one source of time. The offset is checked here as well as at Play.
      const offset = timecodeOffsetFrames(s.timecode);
      const timecodeTail = this.core.incomingTail;
      this.core.incomingTail = null;
      const songKey = this.core.songSettingsKey;
      const load = this.core.loadState(s);
      let lastPulse: number | undefined;
      const handle = startMidiScheduler(
        {
          cues: load.cues.length ? [...load.cues, ...this.core.playCues(s)] : this.core.playCues(s),
          standing: load.standing.length ? load.standing : undefined,
          position: cuePosition,
          duration: player.duration,
          origin,
          // The start tempo and play trigger are due at the start of the count-in: the start position's clock time less the count-in. Song position
          // zero is not that time when starting mid-song, so the message would be older than STALE_MS and dropped.
          tempoAt: origin + (cuePosition * 1000) / rate - this.core.countInMs,
          bpm: s.rhythmTempo ?? s.bpm,
          rate,
          clock: s.clock && offset === null,
          clockGrid: s.clockGrid ?? undefined,
          timecode: offset === null ? undefined : { fps: s.timecode.fps, offset },
          timecodeTail: timecodeTail ?? undefined,
          tempo: this.core.startTempo,
          prepared: skipChase ? undefined : this.core.openingPrepared,
          openingChase: !skipChase,
          playTriggers,
          lookahead: s.portId === BLUETOOTH_PORT_ID ? BLUETOOTH_LOOKAHEAD : SYSTEM_LOOKAHEAD,
          pedalChannel: s.tempoChannel,
          chaseTriggers: chaseTriggers(),
        },
        (message) => {
          // A replaced output object (same port id) is never sent to; the statechange handler disarms.
          if (this.core.output !== output) return;
          this.core.sendPerformance(message.bytes, message.due - performance.timeOrigin + cueDelay, message.label);
          if (message.bytes[0] === 248) {
            const length = lastPulse === undefined ? 0 : message.due - lastPulse;
            if (length > 0) useMidiDiagnostics.getState().recordClockTempo(songKey, Math.round(600_000 / (CLOCK_PPQN * length)) / 10);
            lastPulse = message.due;
          }
        },
        fault,
        this.core.readyWorker ?? undefined,
        this.core.degraded,
      );
      this.core.readyWorker = null;
      this.core.startTempo = null;
      this.core.openingPrepared = undefined;
      this.core.scheduler = handle;
      this.core.sendPlan();
      // Audio position is a checkpoint, not the scheduling clock. A missing or
      // frozen checkpoint makes the worker stop producing new batches.
      const timer = setInterval(() => {
        const checkpoint = checkpointOf(player);
        handle.sync(checkpoint.position, checkpoint.at);
      }, 50);
      return () => {
        clearInterval(timer);
        handle.stop();
        if (this.core.scheduler === handle) this.core.scheduler = null;
      };
    } catch (e) {
      fault(e instanceof Error ? e.message : String(e));
    }
  }
}

/** The player's matched (position, clock time) pair, or the position against the clock now for a player that cannot give one. */
function checkpointOf(player: Pick<StemPlayer, "position"> & Partial<Pick<StemPlayer, "checkpoint">>): { position: number; at: number } {
  return player.checkpoint ? player.checkpoint() : { position: player.position, at: midiNow() };
}
