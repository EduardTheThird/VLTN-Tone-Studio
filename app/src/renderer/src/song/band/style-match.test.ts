import { describe, expect, it } from "vitest";
import { fixedBeatGrid } from "./beat-grid";
import { guitarAccents, heardFeel, matchNote, matchRhythm } from "./style-match";
import { STYLE_IDS } from "./styles";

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

describe("fair comparison and the feel heard (spec 251)", () => {
  const triplets = [0, 1, 2, 3, 4, 5, 6, 7].flatMap((beat) => [beat * 0.5, beat * 0.5 + 0.5 * 2 / 3]);
  const sixteenths = [0, 1, 2, 3, 4, 5, 6, 7].flatMap((beat) => [beat * 0.5, beat * 0.5 + 0.125, beat * 0.5 + 0.375]);

  it("reads straight, triplet or unclear from the accents between the beats", () => {
    expect(heardFeel(grid, passage, accents(sixteenths))).toBe("straight");
    expect(heardFeel(grid, passage, accents(triplets))).toBe("triplet");
    expect(heardFeel(grid, passage, accents([0, 0.5, 1, 1.5, 2]))).toBe("unclear");
    expect(heardFeel({ ...fixedBeatGrid(120, 0, 2, 8), meter: "6/8" }, passage, accents(triplets))).toBe("unclear");
  });

  it("leaves out styles in another meter, and triplet styles for a straight feel, unless asked to keep them", () => {
    const straight = match(sixteenths)!;
    expect(straight.feel).toBe("straight");
    expect(straight.leftOut).toEqual({ meter: 2, feel: 1 });
    expect([...straight.drums, ...straight.bass].map(({ style }) => style)).not.toContain("shuffle");
    const kept = matchRhythm(grid, passage, accents(sixteenths), 3, 3, 0.5, 4, { reinterpret: true })!;
    expect(kept.leftOut).toEqual({ meter: 0, feel: 0 });
    const triplet = match(triplets)!;
    expect(triplet.leftOut).toEqual({ meter: 2, feel: 0 });
    const waltz = matchRhythm(fixedBeatGrid(120, 0, 3, 8), passage, accents([0, 0.5, 1, 1.5, 2, 2.5, 3]), 3, 3, 0.5, 4)!;
    expect(waltz.drums.map(({ style }) => style)).toEqual(["three-four"]);
    expect(waltz.leftOut.meter).toBe(STYLE_IDS.length - 1);
  });

  it("scores every style on the same number of patterns, so extra measured grooves give no extra tries", () => {
    const patterns = [
      [0, 0.375, 0.75, 1.25, 1.5, 2, 2.375, 2.75, 3.25, 3.5],
      [0, 0.25, 0.5, 1, 1.125, 1.5, 2, 2.25, 2.5, 3, 3.125, 3.5],
      [0, 0.75, 1, 1.75, 2, 2.75, 3, 3.75],
      sixteenths,
    ];
    for (const times of patterns) {
      for (const energy of [4, 5] as const) {
        const measured = matchRhythm(grid, passage, accents(times), energy, 3, 0.5, 4)!;
        const base = matchRhythm(grid, passage, accents(times), energy, 3, 0.5, 3)!;
        expect(measured.drums).toEqual(base.drums);
      }
    }
  });

  it("says what was heard and what was left out", () => {
    const empty = { drums: [], bass: [], feel: "unclear" as const, leftOut: { meter: 15, feel: 0 } };
    expect(matchNote(empty)).toBe("No style plays this many beats in a bar. Include other meters and feels to compare them anyway.");
    const some = { drums: [{ style: "rock" as const, score: 1 }], bass: [], feel: "straight" as const, leftOut: { meter: 2, feel: 1 } };
    expect(matchNote(some)).toBe("Straight feel heard. Left out 2 styles with another number of beats in a bar and 1 triplet style.");
    expect(matchNote({ ...some, feel: "triplet", leftOut: { meter: 0, feel: 0 } })).toBe("Triplet feel heard. A straight style follows it with Swing.");
    expect(matchNote({ ...some, feel: "unclear", leftOut: { meter: 0, feel: 0 } })).toBe("");
  });
});
