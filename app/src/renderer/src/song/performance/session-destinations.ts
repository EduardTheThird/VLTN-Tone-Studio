import { stageOperationActive } from "@/state/stage-operation";
import { type Cue, expandSectionCues, type MidiTrigger } from "./chart";
import { loadState, noteCleanup, SentState, switchControllers } from "./load-state";
import { type MidiDestination, resolveDestinations } from "./midi-destinations";
import { useMidiConfiguration } from "./midi-configuration";
import { useMidiDiagnostics } from "./midi-diagnostics";
import { SYSTEM_LOOKAHEAD, type SchedulerJump } from "./midi-scheduler";
import { midiNow, startMidiScheduler } from "./midi-scheduler-client";
import { checkpointOf, type Effect, type MidiOutput, type SessionCore, type SessionState } from "./session-core";

/** What the performer sees of one named output. */
export interface DestinationView {
  role: string;
  /** on: cues go out. off: the performer has it off. check: it came back mid-song and waits for the performer. gone: no port to send to. */
  state: "on" | "off" | "check" | "gone";
  /** Why, when it is gone. */
  reason: string;
}

/** What outlives a song: a playlist's next session takes the outputs over as they stand. */
interface Standing {
  /** The port cues last went to. Null while the output is off. */
  port: MidiOutput | null;
  /** The port went away while cues went to it, so its return mid-song asks first (spec 215). */
  lost: boolean;
  /** Panic or a sleep turned it off: nothing turns it on but the performer. */
  heldOff: boolean;
  /** Its clock was started and not stopped. */
  clockRuns: boolean;
  sent: SentState;
  notes: Set<number>;
  /** Cleanup that could not reach the port. It goes out when cues reach it again. */
  owed: number[][];
}
const standings = new Map<string, Standing>();
const standingOf = (role: string): Standing => {
  let standing = standings.get(role);
  if (!standing) standings.set(role, (standing = { port: null, lost: false, heldOff: false, clockRuns: false, sent: new SentState(), notes: new Set(), owed: [] }));
  return standing;
};
/** For tests: forgets every named output, as a new start of the app does. */
export const resetDestinationsForTests = () => standings.clear();

/**
 * The named MIDI outputs besides the main one (spec 229): each has its own scheduler, port and remembered state, so what happens to one
 * never touches another, or the main output. They follow the same rules as the main output: a load command goes out once for a song, a
 * start brings the pedals to the state the song has there, a stop leaves nothing held, and a cable that comes back mid-song waits for the
 * performer.
 */
export class SessionDestinations {
  constructor(private readonly core: SessionCore) {}

  private handles = new Map<string, ReturnType<typeof startMidiScheduler>>();
  /** The song each output's load commands last went out for. */
  private loaded = new Map<string, unknown>();
  /** How many starts each output has sent its play commands for (see `SessionCore.starts`). */
  private started = new Map<string, number>();
  private held: { role: string; bytes: number[]; label: string }[] = [];
  private expanded: { routed: Cue[]; sections: unknown; byRole: Map<string, Cue[]> } | null = null;
  private unsubscribe: (() => void) | null = null;

  private get configured(): MidiDestination[] {
    return useMidiConfiguration.getState().destinations;
  }

  /** The song's cues for one output, section cues placed. The same array while neither the cues nor the sections change. */
  private cuesFor(role: string, s: SessionState): Cue[] {
    if (this.expanded?.routed !== s.routedCues || this.expanded.sections !== s.sections)
      this.expanded = { routed: s.routedCues, sections: s.sections, byRole: new Map() };
    const { byRole } = this.expanded;
    let cues = byRole.get(role);
    if (!cues) byRole.set(role, (cues = expandSectionCues(s.routedCues.filter((cue) => cue.role === role), s.sections)));
    return cues;
  }

  /** Whether a named output was left on for a port of this computer, which only opening system MIDI reaches. */
  get wantsMidi(): boolean {
    return this.configured.some((d) => d.send && d.port);
  }

  /** Follows the MIDI setup while the session is bound. */
  bind(): void {
    let last = this.configured;
    this.unsubscribe = useMidiConfiguration.subscribe(({ destinations }) => {
      if (destinations === last) return;
      last = destinations;
      this.refresh();
    });
  }
  unbind(): void {
    this.unsubscribe?.();
    this.unsubscribe = null;
  }

  /** Decides again which outputs cues go to: after the ports, the setup or the session changed. */
  refresh = (): void => {
    const { access, portId } = this.core.state;
    const configured = this.configured;
    if (!configured.length && !this.core.state.destinations.length) return;
    const ports = access ? ([...access.outputs.values()] as MidiOutput[]) : [];
    const resolved = resolveDestinations(configured, ports, portId);
    const views = configured.map((d, index): DestinationView => {
      const { port, reason } = resolved[index];
      const standing = standingOf(d.role);
      // Opening MIDI again gives new objects for ports that never went away. The cues go on through the new one without a gap.
      if (standing.port && port && standing.port.id === port.id && standing.port.state === "connected") standing.port = port;
      if (standing.port && standing.port !== port) {
        // The port went away. Nothing more goes to it.
        if (!port) useMidiDiagnostics.getState().fault(`${d.label}: ${reason} Its cues are held; the other outputs go on.`);
        const chosen = port !== null && standing.port.state === "connected";
        this.stopOutput(d.role, chosen);
        standing.port = null;
        // Another port the performer chose is no reconnect.
        standing.lost = !chosen;
      }
      if (!port) return { role: d.role, state: "gone", reason };
      if (!d.send || standing.heldOff || this.core.cuesHeld) {
        if (standing.port) {
          this.stopOutput(d.role, true);
          standing.port = null;
        }
        return { role: d.role, state: "off", reason: "" };
      }
      if (!standing.port) {
        if (standing.lost && this.core.songUnderWay()) return { role: d.role, state: "check", reason: "" };
        standing.port = port;
        // A port that came back is the same device, so its load commands are not sent again (spec 215).
        if (standing.lost && this.loaded.has(d.role)) this.loaded.set(d.role, this.core.state.player);
        // Turned on part-way: this start's play commands are past.
        if (this.core.state.playing) this.started.set(d.role, this.core.starts);
        standing.lost = false;
        for (const bytes of standing.owed.splice(0)) this.send(d.role, bytes, undefined, "cleanup");
      }
      return { role: d.role, state: "on", reason: "" };
    });
    for (const role of standings.keys())
      if (!configured.some((d) => d.role === role)) {
        this.stopOutput(role, true);
        standings.delete(role);
      }
    const before = this.core.state.destinations;
    if (views.length !== before.length || views.some((view, i) => view.role !== before[i].role || view.state !== before[i].state || view.reason !== before[i].reason))
      this.core.set({ destinations: views });
  };

  /** The performer turns one output on or off. On brings its device up to date, with the song's load commands again. */
  setSending = (role: string, on: boolean): void => {
    const standing = standingOf(role);
    standing.heldOff = false;
    standing.lost = false;
    if (on) this.loaded.delete(role);
    const { destinations, update } = useMidiConfiguration.getState();
    const next = destinations.map((d) => (d.role === role ? { ...d, send: on } : d));
    if (destinations.find((d) => d.role === role)?.send !== on) update({ destinations: next });
    this.refresh();
  };

  /** Send cues for the main output is the performer going on after a sleep, so the outputs they had on go on with it. */
  resume(): void {
    for (const d of this.configured) {
      const standing = standingOf(d.role);
      if (!standing.heldOff) continue;
      standing.heldOff = false;
      this.loaded.delete(d.role);
    }
    this.refresh();
  }

  /** A sleep turns every output off until the performer goes on. */
  hold(): void {
    for (const d of this.configured) standingOf(d.role).heldOff = true;
    this.refresh();
  }

  /** Panic and Disarm: everything off, and it stays off. */
  disarm(): void {
    const { destinations, update } = useMidiConfiguration.getState();
    this.held = [];
    if (destinations.some((d) => d.send)) update({ destinations: destinations.map((d) => ({ ...d, send: false })) });
    this.refresh();
  }

  /** The performer tries a command on one output. */
  sendNow(role: string, bytes: number[]): void {
    this.send(role, bytes, undefined, "Manual");
  }

  private send(role: string, bytes: number[], timestamp: number | undefined, label: string): void {
    const standing = standingOf(role);
    const { port } = standing;
    if (!port || this.core.state.rehearsal || stageOperationActive()) return;
    const due = timestamp ?? performance.now();
    try {
      port.send(bytes, timestamp);
    } catch (e) {
      this.fail(role, `MIDI send failed: ${e instanceof Error ? e.message : String(e)}.`);
      return;
    }
    standing.sent.note(bytes, due);
    if ((bytes[0] & 240) === 144) standing.notes.add(bytes[0] & 15);
    // What leaves the app may come back in through a THRU input, and must not be taken for a press.
    this.core.remote.echo.record(bytes, due);
    const queued = midiNow();
    const intended = due + performance.timeOrigin;
    useMidiDiagnostics.getState().record({ label: `${label} · ${role}`, intended, queued, lateMs: Math.max(0, queued - intended), bytes });
  }

  /** One output failed: it goes off with a fault that names it, and the others carry on. */
  private fail(role: string, message: string): void {
    const label = this.configured.find((d) => d.role === role)?.label ?? role;
    useMidiDiagnostics.getState().fault(`${label}: ${message} Its cues are held; the other outputs go on.`);
    const standing = standingOf(role);
    this.stopOutput(role, false);
    standing.port = null;
    standing.heldOff = true;
    this.refresh();
  }

  /** Ends one output's scheduled work and lets go of what it holds. Unreachable, the cleanup waits until cues reach the port again. */
  private stopOutput(role: string, reachable: boolean): void {
    this.handles.get(role)?.stop();
    this.handles.delete(role);
    const standing = standings.get(role);
    if (!standing?.port) return;
    const { port, sent, notes } = standing;
    try {
      (port as { clear?: () => void }).clear?.();
    } catch {
      /* a port that is gone has nothing to clear */
    }
    const cleanup = [
      ...sent.cleared(performance.now(), switchControllers(this.cuesFor(role, this.core.state))),
      ...noteCleanup(notes),
      ...(standing.clockRuns ? [[252]] : []),
    ];
    notes.clear();
    standing.clockRuns = false;
    if (!reachable || port.state !== "connected") standing.owed.push(...cleanup);
    else for (const bytes of cleanup) this.send(role, bytes, undefined, "cleanup");
  }

  /** The song's `{midi@…:>role …}` commands of one kind. Held while a stop's effects run, like the main output's (see `sendTriggers`). */
  sendTriggers(kind: MidiTrigger, hold: boolean): void {
    for (const cue of this.core.state.routedCues) {
      if (cue.trigger !== kind || !cue.role || !standings.get(cue.role)?.port) continue;
      for (const bytes of cue.messages) {
        if (hold) this.held.push({ role: cue.role, bytes, label: `Song ${kind} trigger` });
        else this.send(cue.role, bytes, undefined, `Song ${kind} trigger`);
      }
    }
  }
  sendHeld(): void {
    for (const { role, bytes, label } of this.held.splice(0)) this.send(role, bytes, undefined, label);
  }

  /** Follows a section jump, a loop or a speed change, as the main scheduler does. */
  plan(cap: number | null, jump: SchedulerJump | null): void {
    for (const handle of this.handles.values()) handle.plan(cap, jump);
  }

  effects(): Effect[] {
    return [
      { deps: (s) => [s.access, s.portsVersion, s.portId, this.core.cuesHeld, s.playing], run: () => this.refresh() },
      // One effect for each output there can be, so a change to one never restarts another's scheduler.
      ...[0, 1, 2].flatMap((index): Effect[] => {
        const on = (s: SessionState) => (s.destinations[index]?.state === "on" ? s.destinations[index].role : null);
        return [
          { deps: (s) => [on(s), s.player, s.routedCues], run: (s) => this.sendLoad(on(s), s) },
          {
            deps: (s) => {
              const role = on(s);
              return [s.playing, s.player, role, role && this.cuesFor(role, s), s.bpm, s.rhythmTempo, s.clockGrid, role && this.clockFor(role, s)];
            },
            run: (s) => this.runScheduler(on(s), s),
          },
        ];
      }),
    ];
  }

  /** App clock goes to one place: the main output's comes first. */
  private clockFor(role: string, s: SessionState): boolean {
    return !s.clock && !s.timecode.enabled && this.configured.find((d) => d.clock)?.role === role;
  }

  private sendLoad(role: string | null, s: SessionState): void {
    if (!role || !s.player || this.loaded.get(role) === s.player) return;
    this.loaded.set(role, s.player);
    for (const cue of s.routedCues)
      if (cue.role === role && cue.trigger === "load") for (const bytes of cue.messages) this.send(role, bytes, undefined, "Song load trigger");
  }

  private runScheduler(role: string | null, s: SessionState): void | (() => void) {
    const { player } = s;
    if (!role || !s.playing || !player) return;
    const start = this.started.get(role) !== this.core.starts;
    this.started.set(role, this.core.starts);
    const cues = this.cuesFor(role, s);
    const clock = this.clockFor(role, s);
    if (!clock && !cues.length) return;
    const standing = standingOf(role);
    const { position: now, at } = checkpointOf(player);
    // The song starts where Play asked for it, not where the audio is by the time this runs.
    const asked = this.core.startedFrom;
    const position = start && asked !== null && Math.abs(asked - now) < 1 ? asked : now;
    const rate = player.playbackRate;
    const origin = at - (now * 1000) / rate;
    const load = loadState(cues, new Set(), standing.sent);
    if (clock && !standing.clockRuns) {
      standing.clockRuns = true;
      this.send(role, [position < 0.05 ? 250 : 251], origin + (position * 1000) / rate - performance.timeOrigin, "MIDI clock");
    }
    const handle = startMidiScheduler(
      {
        cues: [...load.cues, ...cues],
        standing: load.standing,
        position,
        duration: player.duration,
        origin,
        tempoAt: origin + (position * 1000) / rate,
        bpm: s.rhythmTempo ?? s.bpm,
        rate,
        clock,
        clockGrid: s.clockGrid ?? undefined,
        tempo: null,
        playTriggers: start && this.core.playCommands ? s.routedCues.filter((cue) => cue.role === role && cue.trigger === "play").flatMap((cue) => cue.messages) : [],
        lookahead: SYSTEM_LOOKAHEAD,
      },
      (message) => this.send(role, message.bytes, message.due - performance.timeOrigin, message.label),
      (message) => this.fail(role, message),
      undefined,
      this.core.degraded,
    );
    this.handles.set(role, handle);
    const schedule = this.core.midiPlan();
    if (schedule) handle.plan(schedule.cap, schedule.jump);
    const timer = setInterval(() => {
      const checkpoint = checkpointOf(player);
      handle.sync(checkpoint.position, checkpoint.at);
    }, 50);
    return () => {
      clearInterval(timer);
      handle.stop();
      if (this.handles.get(role) === handle) this.handles.delete(role);
      // A song that hands the set on leaves what it queued to play out, and the next song's session takes the output over.
      if (!this.core.passing) this.stopOutput(role, true);
    };
  }
}
