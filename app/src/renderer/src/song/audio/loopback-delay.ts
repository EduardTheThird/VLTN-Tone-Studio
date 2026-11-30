/*
 * The loop-back delay measurement (pure). The app plays a few sharp beeps on the click output; a cable takes that output back into a
 * mixer input, and the input records it on the same audio clock. The time from each scheduled beep to its arrival is the round trip:
 * the output delay (what the audience hears late compared with what the app schedules) plus the input delay. With the browser's
 * reported input latency the output delay follows; without it, half the round trip is the estimate. MIDI cues go out on the app's
 * clock, so delaying them by the output delay lines the pedals up with what is heard.
 */

/** Where each beep arrived: the first sample after `from` whose level rises above `threshold`, in seconds of the recording. */
export function findOnsets(samples: Float32Array, sampleRate: number, expected: readonly number[], window = 0.4, threshold = 0.1): (number | null)[] {
  return expected.map((from) => {
    const start = Math.max(0, Math.floor(from * sampleRate));
    const end = Math.min(samples.length, Math.ceil((from + window) * sampleRate));
    for (let i = start; i < end; i++) if (Math.abs(samples[i]) >= threshold) return i / sampleRate;
    return null;
  });
}

export interface DelayResult {
  /** Median round trip in milliseconds */
  roundTripMs: number;
  /** The output delay in milliseconds */
  outputMs: number;
  /** How many beeps were found */
  found: number;
  /** The largest difference between two beeps' round trips, a measure of how steady the reading is */
  spreadMs: number;
}

/**
 * The result from the scheduled beep times and their arrivals (both in the shared clock's seconds), or null when fewer than three
 * arrived. `inputLatency` is the browser's reported input delay in seconds, when it has one.
 */
export function loopbackDelay(scheduled: readonly number[], arrived: readonly (number | null)[], inputLatency?: number): DelayResult | null {
  const trips = scheduled.flatMap((at, i) => {
    const got = arrived[i];
    return got === null || got === undefined || got < at ? [] : [(got - at) * 1000];
  });
  if (trips.length < 3) return null;
  const sorted = [...trips].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const roundTripMs = sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  const inputMs = inputLatency !== undefined && inputLatency >= 0 && inputLatency * 1000 < roundTripMs ? inputLatency * 1000 : roundTripMs / 2;
  return {
    roundTripMs: Math.round(roundTripMs * 10) / 10,
    outputMs: Math.round(roundTripMs - inputMs),
    found: trips.length,
    spreadMs: Math.round((sorted.at(-1)! - sorted[0]) * 10) / 10,
  };
}

/** The setting the cue delay may take, in milliseconds */
export const CUE_DELAY_LIMIT_MS = 250;
export const CUE_DELAY_KEY = "vltn.performance.cue-delay.v1";

/** The name the delay of the system default output is saved under. */
const DEFAULT_OUTPUT = "default";

const clampDelay = (ms: number) => Math.max(0, Math.min(CUE_DELAY_LIMIT_MS, Math.round(ms)));

/**
 * The saved delays, by output label (spec 186). Each audio output has its own delay, since an interface's buffer is not the computer's
 * speakers'. A plain number is the single delay earlier versions saved, kept under `legacy` and used for an output with none of its own.
 */
function readDelays(storage: Storage | null): { byOutput: Record<string, number>; legacy: number | null } {
  try {
    const raw = storage?.getItem(CUE_DELAY_KEY);
    if (raw === null || raw === undefined || raw === "") return { byOutput: {}, legacy: null };
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed === "number") return { byOutput: {}, legacy: Number.isFinite(parsed) ? clampDelay(parsed) : null };
    if (!parsed || typeof parsed !== "object") return { byOutput: {}, legacy: null };
    const byOutput: Record<string, number> = {};
    for (const [label, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof value === "number" && Number.isFinite(value)) byOutput[label] = clampDelay(value);
    }
    return { byOutput, legacy: null };
  } catch {
    return { byOutput: {}, legacy: null };
  }
}

/**
 * The saved delay for MIDI cues on the output called `output` (its label; "" is the system default), in whole milliseconds within the
 * limit. An output measured on its own uses its own delay; otherwise the single delay from before per-output delays; else 0.
 */
export function readCueDelay(storage: Storage | null, output = ""): number {
  const { byOutput, legacy } = readDelays(storage);
  return byOutput[output || DEFAULT_OUTPUT] ?? legacy ?? 0;
}

/** Saves `ms` as the cue delay of the output called `output`, keeping the other outputs' delays. */
export function saveCueDelay(storage: Storage | null, ms: number, output = ""): void {
  try {
    const { byOutput, legacy } = readDelays(storage);
    // An old single delay was measured on whatever output was in use then; it stays with the system default.
    const next: Record<string, number> = legacy !== null && !(DEFAULT_OUTPUT in byOutput) ? { [DEFAULT_OUTPUT]: legacy } : {};
    Object.assign(next, byOutput, { [output || DEFAULT_OUTPUT]: clampDelay(ms) });
    storage?.setItem(CUE_DELAY_KEY, JSON.stringify(next));
  } catch {
    // Without storage the delay lasts for this run only.
  }
}
