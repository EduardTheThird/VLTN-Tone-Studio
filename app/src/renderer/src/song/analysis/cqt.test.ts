import { describe, expect, it } from "vitest";
import { CQT_BINS, CQT_RATE, cqtMagnitudes, halveRate } from "./cqt";
import reference from "./cqt-reference.json";

/** Four seconds of an A major chord with some harmonics, a low A and quiet noise, as the reference was made. */
function chord(): Float32Array {
  const tones: [number, number][] = [
    [110, 0.3],
    [220, 0.2],
    [277.18, 0.2],
    [329.63, 0.2],
    [554.37, 0.1],
    [659.26, 0.1],
    [1318.5, 0.05],
  ];
  // The same 32-bit linear congruential noise the reference used.
  let seed = 12345;
  const noise = () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296 - 0.5;
  };
  return Float32Array.from(
    { length: CQT_RATE * 4 },
    (_, i) => tones.reduce((sum, [f, a]) => sum + a * Math.sin((2 * Math.PI * f * i) / CQT_RATE), 0) + 0.1 * noise(),
  );
}

describe("cqtMagnitudes", () => {
  it("matches the reference library's constant-Q magnitudes (log) closely", () => {
    const { frames, data } = cqtMagnitudes(chord());
    expect(frames).toBe(reference.nframes);
    const errors: number[] = [];
    const loud: number[] = [];
    reference.frames.forEach((frame, i) => {
      for (let k = 0; k < CQT_BINS; k++) {
        const error = Math.abs(Math.log(data[frame * CQT_BINS + k] + 1e-6) - reference.log[i][k]);
        errors.push(error);
        // Bins the chord's notes reach. Between them only noise is left, and the two methods' leakage differs there.
        if (reference.log[i][k] > -1) loud.push(error);
      }
    });
    errors.sort((a, b) => a - b);
    expect(errors[Math.floor(errors.length / 2)]).toBeLessThan(0.05);
    expect(loud.length).toBeGreaterThan(40);
    expect(Math.max(...loud)).toBeLessThan(0.05);
  });

  it("puts a tone's energy in its own bin", () => {
    const tone = Float32Array.from({ length: CQT_RATE * 2 }, (_, i) => Math.sin((2 * Math.PI * 440 * i) / CQT_RATE));
    const { data } = cqtMagnitudes(tone);
    const row = data.subarray(10 * CQT_BINS, 11 * CQT_BINS);
    let loudest = 0;
    for (let k = 1; k < CQT_BINS; k++) if (row[k] > row[loudest]) loudest = k;
    // A4 is 3 octaves and 9 semitones above C1: bin 3·24 + 9·2.
    expect(loudest).toBe(90);
  });
});

describe("halveRate", () => {
  it("keeps a low tone and removes one above the new Nyquist frequency", () => {
    const rate = 1000;
    const low = Float64Array.from({ length: 4000 }, (_, i) => Math.sin((2 * Math.PI * 50 * i) / rate));
    const high = Float64Array.from({ length: 4000 }, (_, i) => Math.sin((2 * Math.PI * 400 * i) / rate));
    const rms = (x: Float64Array) => Math.sqrt(x.slice(100, -100).reduce((s, v) => s + v * v, 0) / (x.length - 200));
    expect(rms(halveRate(low))).toBeCloseTo(Math.SQRT1_2, 2);
    expect(rms(halveRate(high))).toBeLessThan(0.001);
  });
});
