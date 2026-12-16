/*
 * The memory each join of a playlist needs (spec 220, pure).
 *
 * While a song plays, the next one is loaded beside it, so the heaviest moment of a set is the heaviest pair of neighbours, not the
 * longest song. Each entry's estimate has three parts: the decoded audio of its tracks, the render a saved speed or pitch makes of
 * the tracks it plays, and the extra tracks live band changes keep ready. A song that comes twice in a row is loaded twice, as the
 * playlist loads it, so it counts twice. These are estimates from file shapes: what the app actually holds is measured separately.
 */

/** The decoded audio a playing song and the next one may hold together before a warning. */
export const PCM_BUDGET = 1.5 * 1024 ** 3;

export interface EntryMemory {
  /** Decoded audio of the song's tracks, source and stems. */
  audio: number;
  /** The speed or pitch render of the tracks it plays. Zero at its own speed. */
  render: number;
  /** The extra tracks live band changes keep ready. */
  variants: number;
}

export interface PairMemory {
  /** The entry, from 1. */
  entry: number;
  /** The entry loaded beside it, or null for the last one. */
  next: number | null;
  /** The two entries' parts added together. */
  parts: EntryMemory;
  total: number;
  over: boolean;
}

const sum = (m: EntryMemory): number => m.audio + m.render + m.variants;

/** One estimate per entry: the entry with the next one loaded beside it. Entries that could not be checked give null. */
export function pairMemory(entries: readonly (EntryMemory | undefined)[], budget = PCM_BUDGET): (PairMemory | null)[] {
  return entries.map((current, i) => {
    if (!current) return null;
    const next = entries[i + 1];
    const parts = next
      ? { audio: current.audio + next.audio, render: current.render + next.render, variants: current.variants + next.variants }
      : { ...current };
    const total = sum(parts);
    return { entry: i + 1, next: next ? i + 2 : null, parts, total, over: total > budget };
  });
}

/** The pair that needs the most, the first of equals. Null when nothing could be estimated. */
export function heaviestPair(pairs: readonly (PairMemory | null)[]): PairMemory | null {
  return pairs.reduce<PairMemory | null>((best, pair) => (pair && (!best || pair.total > best.total) ? pair : best), null);
}

export const gib = (bytes: number): string => `${(bytes / 1024 ** 3).toFixed(2)} GiB`;

/** "1.02 GiB of tracks, 0.15 GiB of speed or pitch renders": the parts that are not zero. */
export function partsText(parts: EntryMemory): string {
  const named: [number, string][] = [
    [parts.audio, "tracks"],
    [parts.render, "speed or pitch renders"],
    [parts.variants, "live band changes"],
  ];
  return named
    .filter(([bytes]) => bytes > 0)
    .map(([bytes, name]) => `${gib(bytes)} of ${name}`)
    .join(", ");
}

/** The sentence an entry's check shows about its memory. */
export function pairNote(pair: PairMemory): string {
  const who = pair.next ? "This song and the next preload" : "This song";
  const breakdown = pair.parts.render || pair.parts.variants ? ` (${partsText(pair.parts)})` : "";
  return `${who}: about ${gib(pair.total)} estimated decoded audio${breakdown}${pair.over ? ", over the 1.5 GiB audio memory budget." : "."}`;
}

/** The summary of the set's heaviest join, for the top of the check. */
export function heaviestText(pair: PairMemory): string {
  const where = pair.next ? `entry ${pair.entry} with entry ${pair.next} loaded next` : `entry ${pair.entry}`;
  return `Heaviest moment for memory: ${where}, about ${gib(pair.total)} estimated decoded audio (${partsText(pair.parts) || "nothing"}). ${
    pair.over ? "That is over the 1.5 GiB budget: split the set there, or use songs at their own speed." : "That is within the 1.5 GiB budget."
  }`;
}

/** What the app measured, kept apart from the estimate, because an estimate is not what the computer holds. */
export function measuredText(reading: { workingSetKb: number; peakWorkingSetKb: number; freeKb: number } | null): string {
  if (!reading) return "This build can't measure the app's memory, so only the estimate is shown.";
  const gb = (kb: number) => `${(kb / 1024 / 1024).toFixed(1)} GB`;
  return `Measured now: the app uses ${gb(reading.workingSetKb)} (its peak so far ${gb(reading.peakWorkingSetKb)}), and ${gb(reading.freeKb)} is free.`;
}
