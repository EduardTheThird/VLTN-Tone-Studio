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

/** The saved delay for MIDI cues, in whole milliseconds within the limit; 0 when none is saved. */
export function readCueDelay(storage: Storage | null): number {
  try {
    const value = Number(storage?.getItem(CUE_DELAY_KEY));
    return Number.isFinite(value) ? Math.max(0, Math.min(CUE_DELAY_LIMIT_MS, Math.round(value))) : 0;
  } catch {
    return 0;
  }
}

export function saveCueDelay(storage: Storage | null, ms: number): void {
  try {
    storage?.setItem(CUE_DELAY_KEY, String(Math.max(0, Math.min(CUE_DELAY_LIMIT_MS, Math.round(ms)))));
  } catch {
    // Without storage the delay lasts for this run only.
  }
}
