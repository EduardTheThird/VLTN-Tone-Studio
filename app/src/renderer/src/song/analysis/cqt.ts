// The constant-Q spectrum the trained chord model reads (spec 184): 144 bins, 24 per octave from C1 (six octaves), at 22.05 kHz with a hop
// of 2048 samples, the magnitudes of Hann-windowed complex kernels of constant Q, normalised as the common music-analysis library does
// (each kernel's taps sum to one in magnitude, then scaled by the square root of its length). The lower octaves are read from the
// signal halved in rate once per octave, so every kernel is short. Checked against that library on test signals (cqt.test.ts).

export const CQT_RATE = 22050;
export const CQT_HOP = 2048;
export const CQT_BINS = 144;
export const BINS_PER_OCTAVE = 24;
/** C1. */
export const CQT_FMIN = 32.70319566257483;

const OCTAVES = CQT_BINS / BINS_PER_OCTAVE;
const Q = 1 / (Math.pow(2, 1 / BINS_PER_OCTAVE) - 1);

/** Taps of the half-band low-pass used before each halving of the rate: a Blackman-windowed sinc. */
const HALF_BAND = (() => {
  const taps = 63;
  const filter = new Float64Array(taps);
  let sum = 0;
  for (let i = 0; i < taps; i++) {
    const n = i - (taps - 1) / 2;
    const x = 0.5 * n;
    const sinc = x === 0 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x);
    const blackman = 0.42 - 0.5 * Math.cos((2 * Math.PI * i) / (taps - 1)) + 0.08 * Math.cos((4 * Math.PI * i) / (taps - 1));
    filter[i] = 0.5 * sinc * blackman;
    sum += filter[i];
  }
  for (let i = 0; i < taps; i++) filter[i] /= sum;
  return filter;
})();

/** Low-passes `signal` below half its Nyquist frequency and keeps every other sample. */
export function halveRate(signal: Float64Array): Float64Array<ArrayBuffer> {
  const half = (HALF_BAND.length - 1) / 2;
  const out = new Float64Array(Math.ceil(signal.length / 2));
  for (let o = 0; o < out.length; o++) {
    const centre = 2 * o;
    let sum = 0;
    for (let t = 0; t < HALF_BAND.length; t++) {
      const i = centre + t - half;
      if (i >= 0 && i < signal.length) sum += signal[i] * HALF_BAND[t];
    }
    out[o] = sum;
  }
  return out;
}

/** One bin's kernel at its octave's rate: the first tap's offset from the frame centre, and the taps (conjugated, normalised). */
interface Kernel {
  first: number;
  re: Float64Array;
  im: Float64Array;
  /** √ of the kernel's length at the full rate: the scale applied to the bin. */
  scale: number;
}

/** The kernels made so far, by tuning in cents. */
const kernelSets = new Map<number, Kernel[]>();

/**
 * The kernels of all bins for a tuning (cents from A440), made once. Bin k's octave is read at the full rate divided by
 * 2^(OCTAVES − 1 − octave).
 */
function cqtKernels(tuningCents: number): Kernel[] {
  const known = kernelSets.get(tuningCents);
  if (known) return known;
  const kernels: Kernel[] = [];
  kernelSets.set(tuningCents, kernels);
  const fmin = CQT_FMIN * Math.pow(2, tuningCents / 1200);
  for (let k = 0; k < CQT_BINS; k++) {
    const octave = Math.floor(k / BINS_PER_OCTAVE);
    const factor = Math.pow(2, OCTAVES - 1 - octave);
    const rate = CQT_RATE / factor;
    const frequency = fmin * Math.pow(2, k / BINS_PER_OCTAVE);
    const fullLength = (Q * CQT_RATE) / frequency;
    const length = fullLength / factor;
    const first = Math.floor(-length / 2);
    const count = Math.floor(length / 2) - first;
    const re = new Float64Array(count);
    const im = new Float64Array(count);
    let total = 0;
    for (let n = 0; n < count; n++) {
      // A periodic Hann window over the taps, on a complex tone at the bin's frequency, centred on the frame.
      const window = 0.5 - 0.5 * Math.cos((2 * Math.PI * n) / count);
      const phase = (2 * Math.PI * frequency * (first + n)) / rate;
      re[n] = window * Math.cos(phase);
      // Conjugated, so the bin is a plain sum of signal × kernel.
      im[n] = -window * Math.sin(phase);
      total += window;
    }
    for (let n = 0; n < count; n++) {
      re[n] /= total;
      im[n] /= total;
    }
    kernels.push({ first, re, im, scale: Math.sqrt(fullLength) });
  }
  return kernels;
}

/**
 * The constant-Q magnitudes of `audio` (mono, at CQT_RATE): 1 + ⌊length / CQT_HOP⌋ frames centred on multiples of the hop, outside the
 * signal counted as silence. The bins follow the song's tuning, `tuningCents` from A440. Returns frames × CQT_BINS, row by row.
 */
export function cqtMagnitudes(audio: Float32Array, tuningCents = 0): { frames: number; data: Float32Array } {
  const frames = 1 + Math.floor(audio.length / CQT_HOP);
  const data = new Float32Array(frames * CQT_BINS);
  const all = cqtKernels(tuningCents);
  // The signal at each octave's rate: the top octave at the full rate, each lower one at half the rate of the one above.
  const levels: Float64Array[] = new Array(OCTAVES);
  let current: Float64Array = Float64Array.from(audio);
  for (let octave = OCTAVES - 1; octave >= 0; octave--) {
    levels[octave] = current;
    if (octave > 0) current = halveRate(current);
  }
  for (let k = 0; k < CQT_BINS; k++) {
    const octave = Math.floor(k / BINS_PER_OCTAVE);
    const signal = levels[octave];
    const hop = CQT_HOP / Math.pow(2, OCTAVES - 1 - octave);
    const { first, re, im, scale } = all[k];
    for (let f = 0; f < frames; f++) {
      const start = f * hop + first;
      let sumRe = 0;
      let sumIm = 0;
      const from = Math.max(0, -start);
      const to = Math.min(re.length, signal.length - start);
      for (let n = from; n < to; n++) {
        const x = signal[start + n];
        sumRe += x * re[n];
        sumIm += x * im[n];
      }
      data[f * CQT_BINS + k] = Math.hypot(sumRe, sumIm) * scale;
    }
  }
  return { frames, data };
}
