import { describe, expect, it } from "vitest";
import {
  BORDER,
  CHUNK,
  FPS,
  HOP,
  MEL_BINS,
  MODEL_RATE,
  N_FFT,
  beatsFromScores,
  logMel,
  pickPeaks,
  resample,
  scoreFrames,
  trackWithModel,
  windowStarts,
} from "./beat-model";

const sine = (frequency: number, rate: number, seconds: number) =>
  Float32Array.from({ length: Math.round(rate * seconds) }, (_, i) => Math.sin((2 * Math.PI * frequency * i) / rate));

const rms = (signal: Float32Array, from = 0, to = signal.length) => {
  let sum = 0;
  for (let i = from; i < to; i++) sum += signal[i] * signal[i];
  return Math.sqrt(sum / (to - from));
};

describe("resample", () => {
  it("keeps a tone below the new Nyquist frequency and removes one above it", () => {
    const low = resample(sine(1000, 44100, 1), 44100);
    expect(low.length).toBe(MODEL_RATE);
    expect(rms(low, 2000, 20000)).toBeCloseTo(Math.SQRT1_2, 2);
    const high = resample(sine(15000, 44100, 1), 44100);
    expect(rms(high, 2000, 20000)).toBeLessThan(0.001);
  });

  it("handles a rate that is not a whole multiple", () => {
    const out = resample(sine(440, 48000, 0.5), 48000);
    expect(out.length).toBe(Math.floor(24000 * (MODEL_RATE / 48000)));
    expect(rms(out, 1000, out.length - 1000)).toBeCloseTo(Math.SQRT1_2, 2);
  });
});

describe("logMel", () => {
  // A filterbank that copies FFT bin m to mel band m, so the output shows the magnitude spectrum itself.
  const bins = N_FFT / 2 + 1;
  const identity = new Float32Array(bins * MEL_BINS);
  for (let m = 0; m < MEL_BINS; m++) identity[m * MEL_BINS + m] = 1;

  it("matches a direct centred, Hann-windowed DFT divided by √N", () => {
    const audio = Float32Array.from({ length: 5000 }, (_, i) => Math.sin(i * 0.37) + 0.3 * Math.cos(i * 0.051));
    const { frames, data } = logMel(audio, identity);
    expect(frames).toBe(Math.floor(5000 / HOP) + 1);
    for (const frame of [0, 3, frames - 1]) {
      for (const bin of [0, 5, 60, 127]) {
        let re = 0,
          im = 0;
        for (let n = 0; n < N_FFT; n++) {
          let index = frame * HOP - N_FFT / 2 + n;
          if (index < 0) index = -index;
          if (index >= audio.length) index = 2 * (audio.length - 1) - index;
          const windowed = audio[index] * (0.5 - 0.5 * Math.cos((2 * Math.PI * n) / N_FFT));
          re += windowed * Math.cos((2 * Math.PI * bin * n) / N_FFT);
          im -= windowed * Math.sin((2 * Math.PI * bin * n) / N_FFT);
        }
        const expected = Math.log1p((1000 * Math.hypot(re, im)) / Math.sqrt(N_FFT));
        expect(data[frame * MEL_BINS + bin]).toBeCloseTo(expected, 3);
      }
    }
  });

  it("rejects a filterbank of the wrong size", () => {
    expect(() => logMel(new Float32Array(100), new Float32Array(10))).toThrow(/filterbank/);
  });
});

describe("windows", () => {
  it("covers every frame and keeps the earlier window where two overlap", async () => {
    expect(windowStarts(100)).toEqual([-BORDER]);
    const frames = 4000;
    const starts = windowStarts(frames);
    expect(starts[0]).toBe(-BORDER);
    expect(starts.at(-1)).toBe(frames - (CHUNK - BORDER));
    let call = 0;
    const seen: number[] = [];
    const spect = { frames, data: new Float32Array(frames * MEL_BINS) };
    const scores = await scoreFrames(spect, async (window) => {
      expect(window.length).toBe(CHUNK * MEL_BINS);
      seen.push(call);
      const id = call++;
      return { beat: new Float32Array(CHUNK).fill(id), downbeat: new Float32Array(CHUNK).fill(-id) };
    });
    expect(seen.length).toBe(starts.length);
    expect(scores.beat.every((value) => value >= 0)).toBe(true);
    // The last window was moved back over the one before: the frames both cover keep the earlier window's scores.
    const lastStart = starts.at(-1)!;
    expect(scores.beat[lastStart + BORDER]).toBe(starts.length - 2);
    expect(scores.beat[frames - 1]).toBe(starts.length - 1);
  });

  it("puts the song's frames at their place in the first window, after the padding", async () => {
    const spect = { frames: 10, data: new Float32Array(10 * MEL_BINS).fill(1) };
    await scoreFrames(spect, async (window) => {
      expect(window[(BORDER - 1) * MEL_BINS]).toBe(0);
      expect(window[BORDER * MEL_BINS]).toBe(1);
      expect(window[(BORDER + 10) * MEL_BINS]).toBe(0);
      return { beat: new Float32Array(CHUNK), downbeat: new Float32Array(CHUNK) };
    });
  });
});

describe("peaks", () => {
  it("keeps positive maxima within ±3 frames and merges equal neighbours", () => {
    const scores = new Float32Array(40).fill(-5);
    scores[5] = 2;
    scores[7] = 1; // within 3 frames of a higher peak
    scores[15] = 1;
    scores[16] = 1; // equal neighbours: one peak between them
    scores[30] = -0.5; // a maximum, but not above the threshold
    expect(pickPeaks(scores)).toEqual([5, 15.5]);
  });

  it("gives beat times and snaps each downbeat to its nearest beat", () => {
    const beat = new Float32Array(200).fill(-5);
    const downbeat = new Float32Array(200).fill(-5);
    for (const frame of [10, 35, 60, 85, 110, 135]) beat[frame] = 3;
    downbeat[11] = 2;
    downbeat[109] = 2;
    const found = beatsFromScores({ beat, downbeat });
    expect(found.beats).toEqual([10, 35, 60, 85, 110, 135].map((frame) => frame / FPS));
    expect(found.downbeats).toEqual([10 / FPS, 110 / FPS]);
  });
});

describe("trackWithModel", () => {
  it("runs the whole chain with a stand-in model", async () => {
    const bins = N_FFT / 2 + 1;
    const bank = new Float32Array(bins * MEL_BINS).fill(1 / bins);
    const found = await trackWithModel(new Float32Array(44100 * 2), 44100, bank, async () => {
      const beat = new Float32Array(CHUNK).fill(-1);
      const downbeat = new Float32Array(CHUNK).fill(-1);
      // Window frame BORDER + 25 is song frame 25: half a second in.
      beat[BORDER + 25] = 1;
      beat[BORDER + 50] = 1;
      downbeat[BORDER + 25] = 1;
      return { beat, downbeat };
    });
    expect(found).toEqual({ beats: [0.5, 1], downbeats: [0.5] });
  });
});
