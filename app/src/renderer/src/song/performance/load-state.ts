// The state a song's On load commands gave the pedals, as part of the state chase (see midi-chase.ts). A chart often sets its opening patch
// with `{midi@load: …}` and changes it with timed cues. A trigger has no song time, so a chase to a place before the first timed cue found
// nothing to send: after a trip back to the top, the intro played on the last chorus's patch.
import type { Cue } from "./chart";
import { isChased } from "./midi-chase";

/** Before every song time, so any timed cue is newer and the scheduler never reaches it. */
const LOAD_TIME = -1;

/** What a message sets: a channel's program or one of its controllers. Null for anything that is not lasting state of one channel. */
function stateKey(bytes: readonly number[]): string | null {
  const kind = bytes[0] & 240;
  if (kind === 0xc0) return `p${bytes[0] & 15}`;
  return kind === 0xb0 && bytes.length === 3 ? `c${bytes[0] & 15}:${bytes[1]}` : null;
}

/**
 * The On load commands as cues before the song, for the chase. Only the ones a timed cue of the song can change: a patch nothing else
 * touches is still set, and sending it again would only make a pedal reload it.
 */
export function loadStateCues(cues: readonly Cue[], triggers: ReadonlySet<string>): Cue[] {
  const load = cues.filter((cue) => cue.trigger === "load" && !cue.managed && !cue.rigTempo);
  if (!load.length) return [];
  const timed = cues.filter((cue) => !cue.trigger || cue.trigger === "section").flatMap((cue) => cue.messages);
  const changed = new Set(timed.map(stateKey));
  const patched = new Set(timed.filter((bytes) => (bytes[0] & 240) === 0xc0).map((bytes) => bytes[0] & 15));
  return load.flatMap((cue) => {
    const asTimed: Cue = { ...cue, trigger: undefined, time: LOAD_TIME };
    const messages = cue.messages.filter((bytes) => {
      if (!isChased(asTimed, bytes, triggers)) return false;
      const key = stateKey(bytes);
      // A bank select belongs to its channel's program change, so the pair stays whole.
      const bank = (bytes[0] & 240) === 0xb0 && (bytes[1] === 0 || bytes[1] === 32);
      return changed.has(key) || (bank && patched.has(bytes[0] & 15));
    });
    return messages.length ? [{ ...asTimed, messages }] : [];
  });
}

/**
 * The state the song's On load commands set, as cues before its start for the chase, and the messages of it that still stand on the pedals,
 * which a start leaves out.
 */
export function loadState(cues: readonly Cue[], triggers: ReadonlySet<string>, sent: SentState): { cues: Cue[]; standing: number[][] } {
  const load = loadStateCues(cues, triggers);
  const messages = load.flatMap((cue) => cue.messages);
  // A channel's bank and program are one recall, so it goes out whole or not at all.
  const isPreset = (bytes: number[]) => (bytes[0] & 240) === 0xc0 || bytes[1] === 0 || bytes[1] === 32;
  const recalled = new Set(messages.filter((bytes) => isPreset(bytes) && sent.replaced(bytes)).map((bytes) => bytes[0] & 15));
  return { cues: load, standing: messages.filter((bytes) => (isPreset(bytes) ? !recalled.has(bytes[0] & 15) : !sent.replaced(bytes))) };
}

/** A 127 followed by a 0 within this many seconds is a switch pressed and let go, not an effect that stays on. */
const PULSE_SECONDS = 2;

/** The controllers a song uses only as switches: every 127 is followed by its 0 within `PULSE_SECONDS`. */
export function switchControllers(cues: readonly Cue[]): ReadonlySet<string> {
  const moves = new Map<string, { time: number; value: number }[]>();
  for (const cue of cues) {
    if (cue.trigger) continue;
    for (const bytes of cue.messages) {
      const key = stateKey(bytes);
      if (key?.startsWith("c")) moves.set(key, [...(moves.get(key) ?? []), { time: cue.time, value: bytes[2] }]);
    }
  }
  const switches = new Set<string>();
  for (const [key, list] of moves) {
    const inOrder = list.map((move, index) => ({ ...move, index })).sort((a, b) => a.time - b.time || a.index - b.index);
    const presses = inOrder.filter(({ value }) => value === 127).length;
    const pulses = inOrder.filter(({ value, time }, i) => value === 127 && inOrder[i + 1]?.value === 0 && inOrder[i + 1].time - time <= PULSE_SECONDS).length;
    if (presses > 0 && pulses === presses) switches.add(key);
  }
  return switches;
}

/** The messages that end the notes on these channels. CC64 is sustain on synths. */
export const noteCleanup = (channels: Iterable<number>): number[][] =>
  [...channels].flatMap((ch) => [
    [176 + ch, 64, 0],
    [176 + ch, 123, 0],
  ]);

/** What this session last sent for each program and controller, so state that still stands is not sent again. */
export class SentState {
  private values = new Map<string, { value: number; due: number }>();
  /** The last press of each controller, and when its release goes out: null while none was sent. */
  private presses = new Map<string, { bytes: number[]; due: number; release: number | null }>();

  note(bytes: readonly number[], due: number): void {
    const key = stateKey(bytes);
    if (!key) return;
    this.values.set(key, { value: bytes.at(-1)!, due });
    if (bytes.length !== 3) return;
    const press = this.presses.get(key);
    if (bytes[2] === 127) this.presses.set(key, { bytes: [...bytes], due, release: null });
    else if (bytes[2] === 0 && press) press.release = due;
  }

  /**
   * The output's queue was cleared: what was still waiting in it may never have arrived, so it counts as unknown. Returns the releases of
   * the switches that were pressed and whose own release went with the queue, or was still to come: a stopped song leaves none held.
   */
  cleared(now: number, switches: ReadonlySet<string>): number[][] {
    for (const [key, { due }] of this.values) if (due > now) this.values.set(key, { value: -1, due: 0 });
    const releases: number[][] = [];
    for (const [key, { bytes, due, release }] of this.presses) {
      if (due <= now && (release === null || release > now) && switches.has(key)) releases.push([bytes[0], bytes[1], 0]);
    }
    this.presses.clear();
    return releases;
  }

  /** Whether something else has been sent since for what `bytes` sets. Never sent counts as standing: a reconnect recalls nothing (spec 215). */
  replaced(bytes: readonly number[]): boolean {
    const key = stateKey(bytes);
    const last = key ? this.values.get(key) : undefined;
    return last !== undefined && last.value !== bytes.at(-1);
  }
}
