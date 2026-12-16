import { describe, expect, it } from "vitest";
import { fixedBeatGrid, parseBeatGrid, setGridMeter } from "./beat-grid";
import { barLengthChange, barSpans, barStarts, setBarLength } from "./timing";

// 120 BPM in 4 from 0 s: a beat every half second, bars every two seconds, 40 beats to 20 s.
const grid = fixedBeatGrid(120, 0, 4, 20);

describe("setBarLength (spec 239)", () => {
  it("shortens one bar by a beat and moves every later bar line with it, so no later bar or beat time drifts", () => {
    const next = setBarLength(grid, 2, 3);
    expect(next.beats).toEqual(grid.beats);
    const spans = barSpans(next);
    expect(spans.slice(0, 4).map((span) => span.beats)).toEqual([4, 4, 3, 4]);
    // Every bar after the short one keeps four beats, to the end.
    expect(spans.slice(3, -1).every((span) => span.beats === 4)).toBe(true);
    expect(barStarts(next).slice(0, 5)).toEqual([0, 4, 8, 11, 15]);
    expect(barStarts(next)[barStarts(next).length - 1] + 4).toBeGreaterThanOrEqual(grid.beats.length);
    expect(parseBeatGrid(next)).toMatchObject({ manualBarLines: true, barStarts: barStarts(next) });
  });

  it("lengthens a bar, dropping lines pushed past the end", () => {
    const next = setBarLength(grid, 1, 6);
    expect(barStarts(next).slice(0, 4)).toEqual([0, 4, 10, 14]);
    expect(barStarts(next).every((start) => start < grid.beats.length)).toBe(true);
  });

  it("refuses a length that cannot be used and leaves the grid as it was", () => {
    expect(setBarLength(grid, 2, 4)).toBe(grid);
    expect(setBarLength(grid, 2, 0)).toBe(grid);
    expect(setBarLength(grid, 2, 9)).toBe(grid);
    expect(setBarLength(grid, 2, 2.5)).toBe(grid);
    expect(setBarLength(grid, barStarts(grid).length - 1, 3)).toBe(grid);
    expect(setBarLength(grid, -1, 3)).toBe(grid);
  });

  it("keeps a pickup before the downbeat and a 6/8 grid's meter", () => {
    const pickup = { ...fixedBeatGrid(120, 0, 4, 20), downbeat: 1 };
    expect(barStarts(setBarLength(pickup, 0, 2)).slice(0, 3)).toEqual([1, 3, 7]);
    const compound = setGridMeter(fixedBeatGrid(100, 0, 4, 20), "6/8");
    const next = setBarLength(compound, 1, 1);
    expect(next.meter).toBe("6/8");
    expect(barSpans(next)[1].beats).toBe(1);
  });

  it("previews how many later lines move, how far and when the next bar then starts", () => {
    expect(barLengthChange(grid, 2, 3)).toEqual({ lines: barStarts(grid).length - 3, beats: -1, from: 6, to: 5.5 });
    expect(barLengthChange(grid, 2, 4)).toBeNull();
  });
});
