/*
 * Cue-to-sound timing (spec 227 phase 1, pure). A measurement sends a cue at a planned instant and records the rig's return, with a
 * steady reference signal going through it, so the moment the sound changes can be found in the recording. Each stage is kept apart: the
 * planned instant, when the MIDI worker handed it over, when the Web MIDI call was made, an optional independent MIDI observation and the
 * audible change. The report gives the median, 95th percentile and worst case for each route, action and patch pair, with the
 * measurement's own uncertainty, and suggests an advance only for a delay that repeats. It never moves one kind of cue on the evidence of
 * another: a patch-change test says nothing about triggers.
 *
 * Times are milliseconds on the app's clock (performance.now). Audio times come from the recording's own clock and are mapped onto the
 * app's clock with `fitClocks`, which removes both the offset and the drift between the two.
 */

export interface ClockPair {
  /** The app's clock, in milliseconds */
  local: number;
  /** The audio clock at the same moment, in milliseconds */
  audio: number;
}

export interface ClockFit {
  /** local = audio × (1 + ppm / 1e6) + offsetMs */
  offsetMs: number;
  ppm: number;
  /** The largest distance of a pair from the fitted line, in milliseconds: how far a mapped time can be trusted */
  residualMs: number;
}

/** A least-squares line through the pairs. Needs two pairs at least 100 ms apart. */
export function fitClocks(pairs: readonly ClockPair[]): ClockFit | null {
  if (pairs.length < 2) return null;
  const n = pairs.length;
  const meanAudio = pairs.reduce((s, p) => s + p.audio, 0) / n;
  const meanLocal = pairs.reduce((s, p) => s + p.local, 0) / n;
  const spread = pairs.reduce((s, p) => s + (p.audio - meanAudio) ** 2, 0);
  if (Math.max(...pairs.map((p) => p.audio)) - Math.min(...pairs.map((p) => p.audio)) < 100 || spread === 0) return null;
  const slope = pairs.reduce((s, p) => s + (p.audio - meanAudio) * (p.local - meanLocal), 0) / spread;
  const offsetMs = meanLocal - slope * meanAudio;
  const residualMs = Math.max(...pairs.map((p) => Math.abs(p.local - (slope * p.audio + offsetMs))));
  return { offsetMs, ppm: (slope - 1) * 1e6, residualMs };
}

/** An audio-clock time on the app's clock. */
export const toLocal = (fit: ClockFit, audioMs: number): number => audioMs * (1 + fit.ppm / 1e6) + fit.offsetMs;

/**
 * Where the level of a steady signal steps up or down between `fromS` and `toS`, in seconds of the recording: the middle of the first
 * window whose level is past halfway between the level before and after. Null when the step is smaller than `minDb`, so a change nobody
 * would hear is never reported as one. The answer is good to half a window.
 */
export function findLevelStep(samples: Float32Array, rate: number, fromS: number, toS: number, windowMs = 2, minDb = 6): number | null {
  const size = Math.max(1, Math.round((windowMs / 1000) * rate));
  const start = Math.max(0, Math.floor(fromS * rate));
  const end = Math.min(samples.length, Math.ceil(toS * rate));
  const levels: number[] = [];
  for (let at = start; at + size <= end; at += size) {
    let sum = 0;
    for (let i = at; i < at + size; i++) sum += samples[i] * samples[i];
    levels.push(Math.sqrt(sum / size));
  }
  const edge = Math.max(1, Math.floor(levels.length / 5));
  if (levels.length < 2 * edge + 1) return null;
  const mean = (values: number[]) => values.reduce((s, v) => s + v, 0) / values.length;
  const before = mean(levels.slice(0, edge));
  const after = mean(levels.slice(-edge));
  const quiet = Math.max(Math.min(before, after), 1e-6);
  if (20 * Math.log10(Math.max(before, after) / quiet) < minDb) return null;
  const middle = (before + after) / 2;
  const rising = after > before;
  const index = levels.findIndex((level) => (rising ? level >= middle : level <= middle));
  return index < 0 ? null : (start + index * size + size / 2) / rate;
}

export type CueAction = "patch" | "control" | "trigger" | "tempo";

export interface CueTimingSample {
  /** The output path, such as "GP-180 over USB" */
  route: string;
  action: CueAction;
  /** For a patch change, the patches it went from and to, such as "12 → 13" */
  pair?: string;
  /** The cue delay that applied while this sample was taken */
  cueDelayMs: number;
  plannedMs: number;
  /** When the worker handed the message over */
  deliveredMs?: number;
  /** When the Web MIDI send was called */
  submittedMs?: number;
  /** When an independent MIDI monitor saw the message, on the app's clock */
  observedMidiMs?: number;
  /** When the sound changed in the return recording, on the app's clock. Missing when the recording showed no change. */
  audibleMs?: number;
  /** How far the audible time can be off: half the detection window plus the clock fit's residual */
  uncertaintyMs?: number;
}

export interface TimingStats {
  count: number;
  medianMs: number;
  p95Ms: number;
  worstMs: number;
}

/** Nearest-rank statistics, rounded to a tenth of a millisecond. */
export function timingStats(values: readonly number[]): TimingStats | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const rank = (p: number) => sorted[Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1)];
  const mid = Math.floor(sorted.length / 2);
  const median = sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  const round = (v: number) => Math.round(v * 10) / 10;
  return { count: sorted.length, medianMs: round(median), p95Ms: round(rank(0.95)), worstMs: round(sorted.at(-1)!) };
}

export type Advance = { ms: number; basis: string } | { ms: null; reason: string };

export interface CueTimingGroup {
  route: string;
  action: CueAction;
  pair: string | null;
  samples: number;
  /** Planned to the send call: the app's own lateness */
  dispatch: TimingStats | null;
  /** Send call to an independent MIDI observation */
  midi: TimingStats | null;
  /** Planned to the audible change */
  sound: TimingStats | null;
  /** Samples whose recording showed no change */
  silent: number;
  /** The largest uncertainty of any audible time in the group */
  uncertaintyMs: number | null;
  advance: Advance;
}

export const ADVANCE_MIN_SAMPLES = 5;
/** A delay this small is left alone. */
export const ADVANCE_MIN_MS = 3;

function advanceFor(samples: readonly CueTimingSample[], sound: TimingStats | null, uncertaintyMs: number | null): Advance {
  if (!sound) return { ms: null, reason: "Sound timing unknown: no change was heard in the return recording." };
  if (sound.count < ADVANCE_MIN_SAMPLES) return { ms: null, reason: `Too few measurements: ${sound.count} of the ${ADVANCE_MIN_SAMPLES} needed.` };
  if (new Set(samples.map(({ cueDelayMs }) => cueDelayMs)).size > 1) return { ms: null, reason: "The cue delay changed during the measurements. Measure again with one setting." };
  const scatter = sound.p95Ms - sound.medianMs;
  const allowed = Math.max(3, sound.medianMs / 4, uncertaintyMs ?? 0);
  if (scatter > allowed) return { ms: null, reason: `Not repeatable: the 95th percentile is ${Math.round(scatter * 10) / 10} ms past the median.` };
  if (sound.medianMs < ADVANCE_MIN_MS) return { ms: null, reason: "On time: the sound changes within a few milliseconds of the plan." };
  return { ms: Math.round(sound.medianMs), basis: `${sound.count} measurements, median ${sound.medianMs} ms, 95th percentile ${sound.p95Ms} ms` };
}

/** One group for each route, action and patch pair, in the order first seen. */
export function cueTimingReport(samples: readonly CueTimingSample[]): CueTimingGroup[] {
  const groups = new Map<string, CueTimingSample[]>();
  for (const sample of samples) {
    const key = JSON.stringify([sample.route, sample.action, sample.pair ?? null]);
    groups.set(key, [...(groups.get(key) ?? []), sample]);
  }
  return [...groups.values()].map((group) => {
    const [{ route, action, pair }] = group;
    const heard = group.filter((s) => s.audibleMs !== undefined);
    const uncertainties = heard.flatMap((s) => s.uncertaintyMs === undefined ? [] : [s.uncertaintyMs]);
    const uncertaintyMs = uncertainties.length ? Math.round(Math.max(...uncertainties) * 10) / 10 : null;
    const sound = timingStats(heard.map((s) => s.audibleMs! - s.plannedMs));
    return {
      route,
      action,
      pair: pair ?? null,
      samples: group.length,
      dispatch: timingStats(group.flatMap((s) => s.submittedMs === undefined ? [] : [s.submittedMs - s.plannedMs])),
      midi: timingStats(group.flatMap((s) => s.submittedMs === undefined || s.observedMidiMs === undefined ? [] : [s.observedMidiMs - s.submittedMs])),
      sound,
      silent: group.length - heard.length,
      uncertaintyMs,
      advance: advanceFor(group, sound, uncertaintyMs),
    };
  });
}

/** One line for a group, for a report or a bench session. */
export function cueTimingLine(group: CueTimingGroup): string {
  const what = `${group.route}, ${group.action}${group.pair ? ` ${group.pair}` : ""}`;
  const sound = group.sound
    ? `sound median ${group.sound.medianMs} ms, 95th percentile ${group.sound.p95Ms} ms, worst ${group.sound.worstMs} ms${group.uncertaintyMs !== null ? ` (± ${group.uncertaintyMs} ms)` : ""}`
    : "sound timing unknown";
  const silent = group.silent ? `, ${group.silent} with no change heard` : "";
  const advance = group.advance.ms !== null ? `. Suggested advance ${group.advance.ms} ms for ${group.action} cues on this route only` : `. ${group.advance.reason}`;
  return `${what}: ${sound}${silent}${advance}`;
}
