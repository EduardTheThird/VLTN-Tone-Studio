// How long splits took on this computer (spec 182), so the split options can say how long the next one will take. Each model and
// quality keeps the seconds a split took per second of song, from the latest split. Saved on this computer.

export const SPLIT_TIMING_KEY = "vltn.song.split-timing.v1";

type Timings = Record<string, number>;

const keyOf = (model: string, quality: string) => `${model}:${quality}`;

function read(storage: Storage | null): Timings {
  try {
    const parsed = JSON.parse(storage?.getItem(SPLIT_TIMING_KEY) ?? "{}") as unknown;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Timings) : {};
  } catch {
    return {};
  }
}

function defaultStorage(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

/** Records a finished split: `splitSeconds` of work for `songSeconds` of song. Splits shorter than ten seconds of song are not kept. */
export function recordSplitTime(model: string, quality: string, songSeconds: number, splitSeconds: number, storage = defaultStorage()): void {
  if (!(songSeconds >= 10) || !(splitSeconds > 0)) return;
  const timings = read(storage);
  timings[keyOf(model, quality)] = splitSeconds / songSeconds;
  try {
    storage?.setItem(SPLIT_TIMING_KEY, JSON.stringify(timings));
  } catch {
    /* storage full or unavailable: no estimate next time */
  }
}

/** The expected seconds to split `songSeconds` with this model and quality, from the last such split here. Null when there was none. */
export function estimateSplitSeconds(model: string, quality: string, songSeconds: number, storage = defaultStorage()): number | null {
  const rate = read(storage)[keyOf(model, quality)];
  return typeof rate === "number" && Number.isFinite(rate) && rate > 0 ? rate * songSeconds : null;
}

/** "about 12 minutes", "about 40 seconds". */
export function durationWords(seconds: number): string {
  if (seconds < 90) return `about ${Math.max(10, Math.round(seconds / 10) * 10)} seconds`;
  const minutes = Math.round(seconds / 60);
  return `about ${minutes} minute${minutes === 1 ? "" : "s"}`;
}
