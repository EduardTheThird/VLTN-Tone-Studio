import { describe, expect, it } from "vitest";
import {
  cueTimingLine,
  cueTimingReport,
  findLevelStep,
  fitClocks,
  timingStats,
  toLocal,
  type CueTimingSample,
} from "./cue-timing";

const sample = (over: Partial<CueTimingSample> = {}): CueTimingSample => ({
  route: "GP-180 over USB",
  action: "patch",
  pair: "12 → 13",
  cueDelayMs: 0,
  plannedMs: 1000,
  submittedMs: 1001,
  ...over,
});

/** A seeded generator, so a run gives the same numbers every time. */
function seeded(seed: number) {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 2 ** 32;
    return state / 2 ** 32;
  };
}

describe("fitClocks", () => {
  it("finds a fixed offset between the two clocks", () => {
    const pairs = [0, 1000, 2000, 3000].map((audio) => ({ audio, local: audio + 4321.5 }));
    const fit = fitClocks(pairs)!;
    expect(fit.offsetMs).toBeCloseTo(4321.5, 6);
    expect(fit.ppm).toBeCloseTo(0, 6);
    expect(toLocal(fit, 1500)).toBeCloseTo(5821.5, 6);
  });

  it("removes drift, so a late cue an hour in is not blamed on the rig", () => {
    // The audio clock runs 50 ppm slow: after an hour it is 180 ms behind.
    const pairs = [0, 600_000, 1_800_000, 3_600_000].map((audio) => ({ audio, local: audio * (1 + 50e-6) + 200 }));
    const fit = fitClocks(pairs)!;
    expect(fit.ppm).toBeCloseTo(50, 3);
    expect(toLocal(fit, 3_600_000) - 3_600_000).toBeCloseTo(380, 3);
    expect(fit.residualMs).toBeLessThan(1e-6);
  });

  it("reports how far a noisy pair sits from the line", () => {
    const pairs = [{ audio: 0, local: 10 }, { audio: 1000, local: 1012 }, { audio: 2000, local: 2010 }];
    expect(fitClocks(pairs)!.residualMs).toBeGreaterThan(0.5);
  });

  it("refuses too little to fit", () => {
    expect(fitClocks([{ audio: 0, local: 0 }])).toBeNull();
    expect(fitClocks([{ audio: 0, local: 0 }, { audio: 50, local: 50 }])).toBeNull();
  });
});

describe("findLevelStep", () => {
  const rate = 48_000;
  const tone = (seconds: number, stepAt: number, before: number, after: number) => {
    const out = new Float32Array(Math.round(seconds * rate));
    for (let i = 0; i < out.length; i++) out[i] = Math.sin((2 * Math.PI * 440 * i) / rate) * (i / rate < stepAt ? before : after);
    return out;
  };

  it("finds where the sound changes, to within half a window", () => {
    const at = findLevelStep(tone(1, 0.4321, 0.1, 0.5), rate, 0, 1)!;
    expect(Math.abs(at - 0.4321)).toBeLessThanOrEqual(0.002);
  });

  it("finds a drop as well as a rise", () => {
    const at = findLevelStep(tone(1, 0.6, 0.5, 0.05), rate, 0, 1)!;
    expect(Math.abs(at - 0.6)).toBeLessThanOrEqual(0.002);
  });

  it("reports nothing for a change too small to hear as a patch change", () => {
    expect(findLevelStep(tone(1, 0.5, 0.4, 0.5), rate, 0, 1)).toBeNull();
    expect(findLevelStep(new Float32Array(rate), rate, 0, 1)).toBeNull();
  });
});

describe("timingStats", () => {
  it("gives the median, nearest-rank 95th percentile and worst case", () => {
    const values = Array.from({ length: 20 }, (_, i) => i + 1);
    expect(timingStats(values)).toEqual({ count: 20, medianMs: 10.5, p95Ms: 19, worstMs: 20 });
    expect(timingStats([])).toBeNull();
  });
});

describe("cueTimingReport", () => {
  it("keeps each stage apart", () => {
    const [group] = cueTimingReport([
      sample({ submittedMs: 1002, observedMidiMs: 1003, audibleMs: 1020, uncertaintyMs: 1.5 }),
    ]);
    expect(group.dispatch!.medianMs).toBe(2);
    expect(group.midi!.medianMs).toBe(1);
    expect(group.sound!.medianMs).toBe(20);
    expect(group.uncertaintyMs).toBe(1.5);
  });

  it("suggests an advance for a constant delay", () => {
    const random = seeded(7);
    const samples = Array.from({ length: 50 }, (_, i) =>
      sample({ plannedMs: i * 2000, audibleMs: i * 2000 + 18 + (random() - 0.5) * 2, uncertaintyMs: 1 }),
    );
    const [group] = cueTimingReport(samples);
    expect(group.advance).toMatchObject({ ms: 18 });
    expect(cueTimingLine(group)).toContain("Suggested advance 18 ms for patch cues on this route only");
  });

  it("suggests nothing when the same median comes with scattered outliers", () => {
    const random = seeded(11);
    const samples = Array.from({ length: 50 }, (_, i) => {
      const late = random() < 0.2 ? 40 + random() * 60 : 0;
      return sample({ plannedMs: i * 2000, audibleMs: i * 2000 + 18 + (random() - 0.5) * 2 + late });
    });
    const [group] = cueTimingReport(samples);
    expect(group.sound!.medianMs).toBeGreaterThan(16);
    expect(group.sound!.medianMs).toBeLessThan(21);
    expect(group.advance.ms).toBeNull();
    expect(cueTimingLine(group)).toContain("Not repeatable");
  });

  it("says sound timing is unknown when nothing was heard", () => {
    const [group] = cueTimingReport([sample(), sample(), sample()]);
    expect(group.sound).toBeNull();
    expect(group.silent).toBe(3);
    expect(cueTimingLine(group)).toContain("sound timing unknown");
    expect(cueTimingLine(group)).toContain("Sound timing unknown: no change was heard");
  });

  it("needs enough measurements", () => {
    const [group] = cueTimingReport([1, 2, 3].map((i) => sample({ plannedMs: i * 1000, audibleMs: i * 1000 + 20 })));
    expect(group.advance).toEqual({ ms: null, reason: "Too few measurements: 3 of the 5 needed." });
  });

  it("will not suggest an advance on top of a cue delay that changed mid-measurement", () => {
    const samples = [0, 0, 0, 10, 10, 10].map((cueDelayMs, i) => sample({ cueDelayMs, plannedMs: i * 1000, audibleMs: i * 1000 + 20 }));
    expect(cueTimingReport(samples)[0].advance.ms).toBeNull();
  });

  it("leaves a delay of a couple of milliseconds alone", () => {
    const samples = Array.from({ length: 6 }, (_, i) => sample({ plannedMs: i * 1000, audibleMs: i * 1000 + 1.5 }));
    expect(cueTimingReport(samples)[0].advance).toMatchObject({ ms: null, reason: expect.stringContaining("On time") });
  });

  it("groups by route, action and patch pair, and never moves triggers on patch evidence", () => {
    const patch = Array.from({ length: 6 }, (_, i) => sample({ plannedMs: i * 1000, audibleMs: i * 1000 + 25 }));
    const other = Array.from({ length: 6 }, (_, i) => sample({ pair: "13 → 14", plannedMs: i * 1000, audibleMs: i * 1000 + 8 }));
    const triggers = [sample({ action: "trigger", pair: undefined })];
    const groups = cueTimingReport(patch.concat(other, triggers));
    expect(groups.map((g) => [g.action, g.pair, g.advance.ms])).toEqual([
      ["patch", "12 → 13", 25],
      ["patch", "13 → 14", 8],
      ["trigger", null, null],
    ]);
  });
});
