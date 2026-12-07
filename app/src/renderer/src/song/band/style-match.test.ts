import { expect, it } from "vitest";
import { fixedBeatGrid } from "./beat-grid";
import { guitarAccents, matchRhythm } from "./style-match";

const grid = fixedBeatGrid(120, 0, 4, 8);
const passage = { start: 0, end: 8 };
const accents = (times: number[]) => times.map((time) => ({ time, weight: 1 }));
const match = (times: number[]) => matchRhythm(grid, passage, accents(times), 3, 3, 0.5, 4);

it("ranks meter-aware style matches and requires enough evidence", () => {
  expect(match([0, 0.5])).toBeNull();
  expect(match([8, 8.2, 8.4])).toBeNull();
  const quarter = match([0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5])!;
  const syncopated = match([0, 0.375, 0.75, 1.25, 1.5, 2, 2.375, 2.75, 3.25, 3.5])!;
  expect(quarter.drums).toHaveLength(3);
  expect(quarter.bass).toHaveLength(3);
  expect(quarter.drums[0].score).toBeGreaterThan(0.8);
  expect(syncopated.drums.map(({ style }) => style)).not.toEqual(quarter.drums.map(({ style }) => style));
});

it("finds the guitar attacks at song offsets and rejects a silent stem", () => {
  const sampleRate = 44100;
  const channel = new Float32Array(sampleRate * 3);
  expect(guitarAccents({ sampleRate, channels: [channel] }, 8)).toEqual([]);
  const hits = [0.1, 0.6, 1.3, 2.4];
  for (const hit of hits) {
    const start = Math.round(hit * sampleRate);
    for (let i = 0; i < sampleRate * 0.075; i++) channel[start + i] =
      0.3 * Math.sin(i * 2 * Math.PI * 329.63 / sampleRate) * Math.exp(-(i / sampleRate) * 50);
  }
  const events = guitarAccents({ sampleRate, channels: [channel] }, 8);
  for (const hit of hits) expect(events.some(({ time }) => Math.abs(time - 8 - hit) < 0.022)).toBe(true);
});
