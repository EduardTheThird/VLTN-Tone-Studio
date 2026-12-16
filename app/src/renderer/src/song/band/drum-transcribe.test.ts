import { describe, expect, it } from "vitest";
import { DEFAULT_BAND_SETTINGS, planSections } from "./arrangement";
import { fixedBeatGrid } from "./beat-grid";
import { LEARN_MIN_CONFIDENCE, isBasicDrumPattern, transcribeDrums } from "./drum-transcribe";
import { drumHits, type DrumBand, type DrumHits } from "./drummer-timing";
import { CLOSED_HAT, KICK, SIDE_STICK, SNARE } from "./note";
import type { DrumHit } from "./styles/types";
import { createRandom } from "./random";

const emptyHits = (): DrumHits => ({ kick: [], mid: [], high: [] });
function place(hits: DrumHits, band: DrumBand, bar: number, step: number, peak = 1, decay = 0.04, jitter = 0) {
  hits[band].push({ time: bar * 2 + step * 0.125 + jitter, peak, decay });
}

function learned(hits: DrumHits, bars: number) {
  const duration = bars * 2;
  return transcribeDrums(hits, fixedBeatGrid(120, 0, 4, duration), planSections([], duration, DEFAULT_BAND_SETTINGS))[0];
}

it("recovers a two-bar repeating kick pattern despite 8 ms of jitter", () => {
  const hits = emptyHits();
  for (let bar = 0; bar < 16; bar++) {
    place(hits, "kick", bar, 0, 1, 0.04, 0.008);
    place(hits, "kick", bar, bar % 2 ? 9 : 6, 1, 0.04, -0.008);
    for (const step of [4, 12]) place(hits, "mid", bar, step, 1, 0.04, -0.008);
    for (const step of [2, 6, 10, 14]) place(hits, "high", bar, step, 1, 0.04, 0.008);
  }
  const result = learned(hits, 16);
  expect(result.confidence).toBe(1);
  expect(result.groove?.filter(({ pitch }) => pitch === KICK).map(({ step }) => step)).toEqual([0, 6]);
  expect(result.alternate?.filter(({ pitch }) => pitch === KICK).map(({ step }) => step)).toEqual([0, 9]);
  expect(result.fills).toEqual([]);
});

it("uses a different last bar for the fill and a different phrase end for its turnaround", () => {
  const hits = emptyHits();
  for (let bar = 0; bar < 8; bar++) {
    place(hits, "kick", bar, bar === 3 ? 2 : 0);
    place(hits, "mid", bar, bar === 7 ? 15 : 4);
    place(hits, "high", bar, 8);
  }
  const result = learned(hits, 8);
  expect(result.groove?.map(({ pitch }) => pitch)).toEqual([KICK, SNARE, CLOSED_HAT]);
  expect(result.fills[0]).toContainEqual({ step: 15, pitch: SNARE, velocity: 115 });
  expect(result.turnarounds[0]).toMatchObject({ bar: 3, hits: expect.arrayContaining([{ step: 2, pitch: KICK, velocity: 115 }]) });
});

it("recognizes a short, quiet side-stick and preserves the rank of velocities", () => {
  const hits = emptyHits();
  for (let bar = 0; bar < 4; bar++) {
    place(hits, "mid", bar, 4, 1);
    place(hits, "mid", bar, 8, 0.2, 0.01);
    place(hits, "mid", bar, 12, 0.55);
    place(hits, "kick", bar, 0, 1);
    place(hits, "kick", bar, 8, 10 ** (-18 / 20));
  }
  const result = learned(hits, 4);
  expect(result.groove).toContainEqual({ step: 8, pitch: SIDE_STICK, velocity: 115 });
  expect(result.groove?.filter(({ pitch }) => pitch === KICK).map(({ velocity }) => velocity)).toEqual([115, 40]);
  const snares = result.groove!.filter(({ pitch }) => pitch === SNARE);
  expect(snares[0].velocity).toBeGreaterThan(snares[1].velocity);
});

it("falls back to the style when hits are random or further from any step than the reach", () => {
  const random = createRandom(17);
  const hits = emptyHits();
  for (let bar = 0; bar < 16; bar++) {
    for (const band of ["kick", "mid", "high"] as const) place(hits, band, bar, random.int(16));
  }
  const result = learned(hits, 16);
  expect(result.confidence).toBeLessThan(LEARN_MIN_CONFIDENCE);
  expect(result.groove).toBeNull();
  const off = emptyHits();
  for (let bar = 0; bar < 8; bar++) place(off, "kick", bar, 4, 1, 0.04, 0.055);
  expect(learned(off, 8).groove).toBeNull();
});

it.each([false, true])("classifies a quarter-note stem with optional hats, ghosts and a fill (%s)", (busy) => {
  const sampleRate = 44100;
  const firstBeat = 0.15;
  const duration = 16.15;
  const channel = new Float32Array(Math.round(duration * sampleRate));
  const hit = (step: number, hz: number, peak: number) => {
    const start = Math.round((firstBeat + step * 0.125) * sampleRate);
    for (let i = 0; i < 1000 && start + i < channel.length; i++) {
      channel[start + i] += peak * Math.sin(2 * Math.PI * hz * i / sampleRate) * Math.exp(-i / 200);
    }
  };
  for (let bar = 0; bar < 8; bar++) {
    for (const step of [0, 8]) hit(bar * 16 + step, 75, 0.85);
    for (const step of [4, 12]) hit(bar * 16 + step, 2100, 0.7);
    if (busy) {
      for (const step of [2, 6, 10, 14]) hit(bar * 16 + step, 10000, 0.3);
      hit(bar * 16 + 7, 2100, 0.25);
    }
  }
  if (busy) hit(125, 2100, 0.78);
  const hits = drumHits({ sampleRate, channels: [channel] });
  const grid = fixedBeatGrid(120, firstBeat, 4, duration);
  const plans = planSections([], duration, DEFAULT_BAND_SETTINGS);
  expect(isBasicDrumPattern(hits, grid, plans)).toBe(!busy);
});

it("ignores one missing coincident filter band but notices a new fill hit", () => {
  const hits = emptyHits();
  for (let bar = 0; bar < 8; bar++) {
    for (const step of [0, 4, 8, 12]) {
      place(hits, "kick", bar, step);
      place(hits, "mid", bar, step);
      if (bar !== 7 || step !== 12) place(hits, "high", bar, step);
    }
  }
  const grid = fixedBeatGrid(120, 0, 4, 16);
  const plans = planSections([], 16, DEFAULT_BAND_SETTINGS);
  expect(isBasicDrumPattern(hits, grid, plans)).toBe(true);
  place(hits, "mid", 7, 15, 0.8);
  expect(isBasicDrumPattern(hits, grid, plans)).toBe(false);
});

describe("learning by voice (spec 252)", () => {
  function constantKick(hat: (bar: number) => number[]) {
    const hits = emptyHits();
    for (let bar = 0; bar < 8; bar++) {
      for (const step of [0, 6, 10]) place(hits, "kick", bar, step);
      for (const step of [4, 12]) place(hits, "mid", bar, step);
      for (const step of hat(bar)) place(hits, "high", bar, step, 0.6);
    }
    return hits;
  }
  const pitchSteps = (groove: DrumHit[] | null | undefined, pitch: number) => groove?.filter((hit) => hit.pitch === pitch).map(({ step }) => step);

  it("keeps a constant kick and backbeat under a hi-hat that changes every bar, with only the steady hi-hat steps", () => {
    const random = createRandom(5);
    const hits = constantKick(() => [0, 8, ...Array.from({ length: 5 }, () => random.int(16))]);
    const result = learned(hits, 8);
    expect(result.voices?.kick).toBe(1);
    expect(result.voices?.backbeat).toBe(1);
    expect(result.voices!.hats).toBeLessThan(LEARN_MIN_CONFIDENCE);
    expect(result.hats).toBe("steady");
    expect(pitchSteps(result.groove, KICK)).toEqual([0, 6, 10]);
    expect(pitchSteps(result.groove, SNARE)).toEqual([4, 12]);
    expect(pitchSteps(result.groove, CLOSED_HAT)).toEqual(expect.arrayContaining([0, 8]));
    expect(result.fills).toEqual([]);
    expect(result.turnarounds).toEqual([]);
  });

  it("puts one hi-hat on each beat when the take's hi-hat has no steady step", () => {
    const hits = constantKick((bar) => [(bar * 3 + 1) % 16, (bar * 5 + 3) % 16]);
    const result = learned(hits, 8);
    expect(result.hats).toBe("beats");
    expect(pitchSteps(result.groove, CLOSED_HAT)).toEqual([0, 4, 8, 12]);
  });

  it("learns the whole kit as before when the hi-hat repeats, and adds no hi-hat to a take that has none", () => {
    const steady = learned(constantKick(() => [2, 6, 10, 14]), 8);
    expect(steady.hats).toBeUndefined();
    expect(pitchSteps(steady.groove, CLOSED_HAT)).toEqual([2, 6, 10, 14]);
    const none = learned(constantKick(() => []), 8);
    expect(none.hats).toBeUndefined();
    expect(pitchSteps(none.groove, CLOSED_HAT)).toEqual([]);
  });

  it("does not rescue a section whose kick does not repeat", () => {
    const random = createRandom(9);
    const hits = emptyHits();
    for (let bar = 0; bar < 8; bar++) {
      place(hits, "kick", bar, random.int(16));
      place(hits, "kick", bar, random.int(16));
      for (const step of [4, 12]) place(hits, "mid", bar, step);
      for (let n = 0; n < 4; n++) place(hits, "high", bar, random.int(16));
    }
    const result = learned(hits, 8);
    expect(result.voices!.kick).toBeLessThan(LEARN_MIN_CONFIDENCE);
    expect(result.groove).toBeNull();
    expect(result.hats).toBeUndefined();
  });
});
