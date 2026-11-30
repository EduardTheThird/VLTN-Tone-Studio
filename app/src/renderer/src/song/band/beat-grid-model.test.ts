import { describe, expect, it } from "vitest";
import { gridFromModelBeats } from "./beat-grid";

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
