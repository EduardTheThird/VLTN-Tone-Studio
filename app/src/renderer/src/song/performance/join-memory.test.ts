import { describe, expect, it } from "vitest";
import { heaviestPair, heaviestText, measuredText, pairMemory, pairNote, partsText, PCM_BUDGET } from "./join-memory";

const GiB = 1024 ** 3;
const entry = (audio: number, render = 0, variants = 0) => ({ audio: audio * GiB, render: render * GiB, variants: variants * GiB });

describe("memory by join", () => {
  it("adds each entry to the one loaded after it, and the last stands alone", () => {
    const pairs = pairMemory([entry(0.5), entry(0.6, 0.2), entry(0.3)]);
    expect(pairs.map((p) => p && [p.entry, p.next, +(p.total / GiB).toFixed(2)])).toEqual([
      [1, 2, 1.3],
      [2, 3, 1.1],
      [3, null, 0.3],
    ]);
    expect(pairs[0]?.parts).toEqual(entry(1.1, 0.2));
  });

  it("counts a song that comes twice in a row twice, because the playlist loads it again", () => {
    const [pair] = pairMemory([entry(0.8), entry(0.8)]);
    expect(pair?.total).toBe(1.6 * GiB);
    expect(pair?.over).toBe(true);
  });

  it("skips an entry that could not be checked and does not pair across it", () => {
    const pairs = pairMemory([entry(0.4), undefined, entry(0.4)]);
    expect(pairs[0]).toMatchObject({ next: null, total: 0.4 * GiB });
    expect(pairs[1]).toBeNull();
  });

  it("finds the heaviest pair, the first of equals", () => {
    const pairs = pairMemory([entry(0.2), entry(0.7), entry(0.3), entry(0.1), entry(0.9)]);
    expect(heaviestPair(pairs)?.entry).toBe(2);
    expect(heaviestPair([null])).toBeNull();
  });

  it("names only the parts there are, and warns over the budget", () => {
    expect(partsText(entry(1, 0, 0.25))).toBe("1.00 GiB of tracks, 0.25 GiB of live band changes");
    const [over] = pairMemory([entry(1, 0.6), entry(0.1)]);
    expect(pairNote(over!)).toBe(
      "This song and the next preload: about 1.70 GiB estimated decoded audio (1.10 GiB of tracks, 0.60 GiB of speed or pitch renders), over the 1.5 GiB audio memory budget.",
    );
    const [, last] = pairMemory([entry(0.1), entry(0.2)]);
    expect(pairNote(last!)).toBe("This song: about 0.20 GiB estimated decoded audio.");
    expect(heaviestText(over!)).toMatch(/^Heaviest moment for memory: entry 1 with entry 2 loaded next, about 1\.70 GiB .* over the 1\.5 GiB budget/);
    expect(PCM_BUDGET).toBe(1.5 * GiB);
  });

  it("keeps what was measured apart from the estimate", () => {
    expect(measuredText({ workingSetKb: 2 * 1024 * 1024, peakWorkingSetKb: 3 * 1024 * 1024, freeKb: 1024 * 1024 })).toBe(
      "Measured now: the app uses 2.0 GB (its peak so far 3.0 GB), and 1.0 GB is free.",
    );
    expect(measuredText(null)).toContain("can't measure");
  });
});
