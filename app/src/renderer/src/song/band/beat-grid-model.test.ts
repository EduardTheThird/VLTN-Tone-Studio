import { describe, expect, it } from "vitest";
import { gridFromModelBeats, withoutDoubleTime } from "./beat-grid";

const silence = new Float32Array(44100 * 40);
const beatsEvery = (interval: number, count: number, start = 0.5) => Array.from({ length: count }, (_, i) => start + i * interval);

describe("gridFromModelBeats", () => {
  it("builds a regular 4/4 grid from the model's downbeats", () => {
    const beats = beatsEvery(0.5, 40);
    const downbeats = beats.filter((_, i) => i % 4 === 1);
    const { grid, meter } = gridFromModelBeats({ beats, downbeats }, silence, 44100, 4);
    expect(grid.beats).toEqual(beats);
    expect(grid.downbeat).toBe(1);
    expect(grid.barStarts).toBeUndefined();
    expect(meter).toEqual({ beatsPerBar: 4, confidence: 1 });
    expect(grid.bpm).toBeCloseTo(120);
  });

  it("keeps a short bar the model hears as a bar start", () => {
    const beats = beatsEvery(0.5, 60);
    // Bars of four, one bar of two beats at index 16, then bars of four again.
    const starts = [0, 4, 8, 12, 16, 18, 22, 26, 30, 34, 38, 42, 46, 50, 54, 58];
    const { grid, meter } = gridFromModelBeats({ beats, downbeats: starts.map((i) => beats[i]) }, silence, 44100, 4);
    expect(grid.barStarts).toEqual(starts);
    expect(meter.beatsPerBar).toBe(4);
  });

  it("starts the bar starts at the grid's downbeat when the first heard downbeat is later", () => {
    const beats = beatsEvery(0.5, 60);
    const starts = [6, 10, 14, 18, 20, 24, 28, 32, 36, 40, 44, 48, 52, 56];
    const { grid } = gridFromModelBeats({ beats, downbeats: starts.map((i) => beats[i]) }, silence, 44100, 4);
    expect(grid.downbeat).toBe(2);
    expect(grid.barStarts).toEqual([2, ...starts]);
  });

  it("keeps bars regular when the model's bars mostly disagree with the meter", () => {
    const beats = beatsEvery(0.5, 48);
    const downbeats = beats.filter((_, i) => i % 3 === 0);
    const { grid, meter } = gridFromModelBeats({ beats, downbeats }, silence, 44100, 4);
    expect(grid.barStarts).toBeUndefined();
    expect(meter.beatsPerBar).toBe(3);
  });
});

describe("withoutDoubleTime", () => {
  // As the trained tracker heard one song: eighth notes (0.375 s) with bars of four of them through a 30 s intro, then the song's
  // real beat (0.75 s) with bars of four beats.
  const intro = beatsEvery(0.375, 80, 0.16);
  const rest = beatsEvery(0.75, 260, 30.16);
  const beats = [...intro, ...rest];
  const downbeats = [...intro.filter((_, i) => i % 4 === 0), ...rest.filter((_, i) => i % 4 === 0)];

  it("keeps every other beat in a double-time stretch, in step with the beats after it", () => {
    const { beats: kept } = withoutDoubleTime({ beats, downbeats }, 4);
    expect(kept).toHaveLength(40 + 260);
    const gaps = kept.slice(1).map((time, i) => time - kept[i]);
    for (const gap of gaps) expect(gap).toBeCloseTo(0.75, 5);
    expect(kept[0]).toBeCloseTo(0.16, 5);
  });

  it("keeps the stretch's bar lines a bar apart, in step with the bars after it", () => {
    const { beats: kept, downbeats: bars } = withoutDoubleTime({ beats, downbeats }, 4);
    const indices = bars.map((time) => kept.indexOf(time));
    const lengths = indices.slice(1).map((index, k) => index - indices[k]);
    expect(lengths.every((length) => length === 4)).toBe(true);
    expect(bars).toContain(30.16);
  });

  it("gives the song's tempo to the grid", () => {
    const { grid } = gridFromModelBeats({ beats, downbeats }, new Float32Array(44100 * 230), 44100, 4);
    expect(60 / grid.bpm).toBeCloseTo(0.75, 3);
  });

  it("leaves a steady song, and a single early beat, alone", () => {
    const steady = beatsEvery(0.5, 40);
    const bars = steady.filter((_, i) => i % 4 === 0);
    expect(withoutDoubleTime({ beats: steady, downbeats: bars }, 4)).toEqual({ beats: steady, downbeats: bars });
    const nudged = [...steady];
    nudged[10] -= 0.2;
    expect(withoutDoubleTime({ beats: nudged, downbeats: bars }, 4).beats).toEqual(nudged);
  });
});
