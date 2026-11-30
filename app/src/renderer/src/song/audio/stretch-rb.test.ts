// Runs the real Rubber Band WebAssembly build for speed changes (spec 187): the length is exact, clicks land on song time, and a speed
// change with a pitch shift keeps the speed change's length.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { RubberBandInterface } from "rubberband-wasm";
import { stretchedLength } from "./stretch";
import { stretchPcmRubberBand } from "./stretch-rb";
import type { PcmAudio } from "../types";

const SR = 44100;
let rb: RubberBandInterface;
beforeAll(async () => {
  const bytes = readFileSync(resolve("node_modules/rubberband-wasm/dist/rubberband.wasm"));
  rb = await RubberBandInterface.initialize(await WebAssembly.compile(bytes));
});

/** Short clicks every half second over 8 s, on a quiet tone so the engine has something to hold between them. */
function clickTrain(): { pcm: PcmAudio; clicks: number[] } {
  const length = SR * 8;
  const signal = Float32Array.from({ length }, (_, i) => 0.02 * Math.sin((2 * Math.PI * 220 * i) / SR));
  const clicks: number[] = [];
  for (let t = 0.5; t < 7.5; t += 0.5) {
    clicks.push(t);
    const at = Math.round(t * SR);
    for (let k = 0; k < 64; k++) signal[at + k] += 0.8 * Math.exp(-k / 12) * (k % 2 ? -1 : 1);
  }
  return { pcm: { sampleRate: SR, channels: [signal, signal.slice()] }, clicks };
}

/** The first sample after `from` seconds (within 60 ms) whose level jumps above the quiet tone. */
function onsetAfter(samples: Float32Array, from: number): number | null {
  const start = Math.max(0, Math.round((from - 0.03) * SR));
  const end = Math.min(samples.length, Math.round((from + 0.03) * SR));
  for (let i = start; i < end; i++) if (Math.abs(samples[i]) > 0.3) return i / SR;
  return null;
}

// Rubber Band renders several seconds of audio per test, which a busy CI runner can take longer than the default 5 s for.
describe("stretchPcmRubberBand", { timeout: 30_000 }, () => {
  it("gives exactly the stretched length at 0.8, 0.9 and 1.1", () => {
    const { pcm } = clickTrain();
    for (const rate of [0.8, 0.9, 1.1]) {
      const out = stretchPcmRubberBand(rb, pcm, { rate, semitones: 0, cents: 0 });
      expect(out.channels).toHaveLength(2);
      expect(out.channels[0].length).toBe(stretchedLength(pcm.channels[0].length, rate));
    }
  });

  it("puts each click on song time within 2 ms at 0.9", () => {
    const { pcm, clicks } = clickTrain();
    const rate = 0.9;
    const out = stretchPcmRubberBand(rb, pcm, { rate, semitones: 0, cents: 0 });
    for (const click of clicks) {
      const expected = click / rate;
      const found = onsetAfter(out.channels[0], expected);
      expect(found).not.toBeNull();
      expect(Math.abs(found! - expected)).toBeLessThan(0.002);
    }
  });

  it("keeps the speed change's length when the pitch moves too", () => {
    const { pcm } = clickTrain();
    const out = stretchPcmRubberBand(rb, pcm, { rate: 0.9, semitones: -2, cents: 0 });
    expect(out.channels[0].length).toBe(stretchedLength(pcm.channels[0].length, 0.9));
  });

  it("keeps mono as mono", () => {
    const { pcm } = clickTrain();
    const out = stretchPcmRubberBand(rb, { sampleRate: SR, channels: [pcm.channels[0]] }, { rate: 1.1, semitones: 0, cents: 0 });
    expect(out.channels).toHaveLength(1);
  });
});
