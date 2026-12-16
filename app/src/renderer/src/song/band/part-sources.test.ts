import { describe, expect, it } from "vitest";
import type { SectionPlan } from "./arrangement";
import { fixedBeatGrid } from "./beat-grid";
import { parsePartSources, partSources, sectionSources } from "./part-sources";

// 120 BPM in 4: bars every two seconds, 16 seconds, 8 bars.
const grid = fixedBeatGrid(120, 0, 4, 16);
const plan = (start: number, end: number, extra: Partial<SectionPlan> = {}) =>
  ({ start, end, play: { drums: true, bass: true, keys: false, synth: false }, ...extra }) as unknown as SectionPlan;

describe("partSources (spec 249)", () => {
  it("names each bar by what played it, and joins adjoining bars of the same source", () => {
    const plans = [plan(0, 4), plan(4, 8, { locked: true }), plan(8, 12), plan(12, 16, { play: { drums: false, bass: true, keys: false, synth: false } } as Partial<SectionPlan>)];
    const spans = partSources({ grid, plans }, "drums", { take: [{ start: 0, end: 2 }], original: new Set([2]), learned: new Set() });
    expect(spans).toEqual([
      { start: 0, end: 2, source: "take" },
      { start: 2, end: 4, source: "style" },
      { start: 4, end: 8, source: "kept" },
      { start: 8, end: 12, source: "unclear" },
      { start: 12, end: 16, source: "rest" },
    ]);
    expect(partSources({ grid, plans }, "drums", { take: [], original: new Set([2]), learned: new Set([2]) })[1]).toEqual({ start: 4, end: 8, source: "kept" });
    expect(partSources({ grid, plans }, "drums", { take: [], original: new Set([2]), learned: new Set([2]) }).find(({ start }) => start === 8)?.source).toBe("take-pattern");
  });

  it("tells a simple beat on the take's kick from the style's own simple beat", () => {
    const plans = [plan(0, 16)];
    expect(partSources({ grid, plans }, "drums", { take: [], simple: [{ start: 0, end: 16 }], basicFromTake: true })).toEqual([{ start: 0, end: 16, source: "take-beat" }]);
    expect(partSources({ grid, plans }, "drums", { take: [], simple: [{ start: 0, end: 16 }] })).toEqual([{ start: 0, end: 16, source: "style" }]);
  });

  it("reads saved sources defensively", () => {
    expect(parsePartSources({ drums: [{ start: 0, end: 2, source: "take" }, { start: 2, end: 1, source: "style" }, { start: 2, end: 4, source: "magic" }, "x"] })).toEqual({
      drums: [{ start: 0, end: 2, source: "take" }],
    });
    expect(parsePartSources({ drums: [], bass: "no" })).toBeUndefined();
    expect(parsePartSources(null)).toBeUndefined();
  });

  it("says the sources of one section with the bars they cover", () => {
    const spans = [
      { start: 0, end: 6, source: "take" as const },
      { start: 6, end: 16, source: "style" as const },
    ];
    expect(sectionSources(spans, grid, { start: 4, end: 10 })).toEqual([
      { source: "take", label: "played like the take", bars: "bar 3" },
      { source: "style", label: "style", bars: "bars 4 to 5" },
    ]);
    expect(sectionSources(spans, grid, { start: 0, end: 6 })).toEqual([{ source: "take", label: "played like the take", bars: "bars 1 to 3" }]);
    expect(sectionSources(undefined, grid, { start: 0, end: 6 })).toEqual([]);
  });
});
