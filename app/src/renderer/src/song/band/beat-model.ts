// The trained beat and downbeat tracker (spec 183). The model reads a log-mel spectrogram of the mix in 30-second windows and gives a
// beat and a downbeat score for every 20 ms frame. This module holds everything around the model call: resampling to its rate, the
// spectrogram (which must match the one it was trained on), the overlapping windows, and the peak picking that turns scores into times.
// The model call itself is passed in, so all of this is tested without the model.

import { fft } from "../tonematch/fft";

export const MODEL_RATE = 22050;
export const N_FFT = 1024;
export const HOP = 441;
export const MEL_BINS = 128;
/** Frames per second of the spectrogram and of the model's scores. */
export const FPS = MODEL_RATE / HOP;
/** Frames the model reads at once, and the frames at each edge of a window that are not kept. */
export const CHUNK = 1500;
export const BORDER = 6;
/** A peak must be the highest score within this many frames (±3, 70 ms) and above this score. */
export const PEAK_KERNEL = 7;
export const PEAK_THRESHOLD = 0;
/** Peaks this many frames apart or closer are one peak. */
export const DEDUPLICATE_WIDTH = 1;

/** Kernel phases of the resampler: the fractional position of each output sample is rounded to one of these. */
const PHASES = 1024;
/** Zero crossings of the sinc on each side of the centre. */
const ZEROS = 24;

/**
 * Resamples `input` from `rate` to MODEL_RATE with a windowed-sinc low-pass (Blackman window, ZEROS crossings each side), so nothing above
 * the new Nyquist frequency folds back. The kernel is tabled at PHASES fractional positions. A signal already at the rate is returned.
 */
export function resample(input: Float32Array, rate: number): Float32Array {
  if (rate === MODEL_RATE) return input;
  const ratio = MODEL_RATE / rate;
  const length = Math.floor(input.length * ratio);
  const output = new Float32Array(length);
  // Below the lower of the two Nyquist frequencies, with a little room for the transition band.
  const cutoff = Math.min(1, ratio) * 0.95;
  const reach = Math.ceil(ZEROS / cutoff);
  const taps = 2 * reach + 1;
  const table = new Float32Array(PHASES * taps);
  for (let phase = 0; phase < PHASES; phase++) {
    const fraction = phase / PHASES;
    for (let t = 0; t < taps; t++) {
      const offset = t - reach - fraction;
      const x = offset * cutoff;
      const sinc = x === 0 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x);
      const position = Math.min(1, Math.abs(offset) / (reach + 1));
      const window = 0.42 + 0.5 * Math.cos(Math.PI * position) + 0.08 * Math.cos(2 * Math.PI * position);
      table[phase * taps + t] = sinc * window * cutoff;
    }
  }
  for (let i = 0; i < length; i++) {
    const centre = i / ratio;
    const base = Math.floor(centre);
    const phase = Math.min(PHASES - 1, Math.round((centre - base) * PHASES));
    const row = phase * taps;
    let sum = 0;
    for (let t = 0; t < taps; t++) {
      const j = base - reach + t;
      if (j >= 0 && j < input.length) sum += input[j] * table[row + t];
    }
    output[i] = sum;
  }
  return output;
}

/** The periodic Hann window the spectrogram uses. */
function hann(size: number): Float64Array {
  const window = new Float64Array(size);
  for (let n = 0; n < size; n++) window[n] = 0.5 - 0.5 * Math.cos((2 * Math.PI * n) / size);
  return window;
}

/** Index `i` of a signal mirrored at both ends without repeating the edge sample (reflect padding). */
function reflect(i: number, length: number): number {
  if (length === 1) return 0;
  const period = 2 * (length - 1);
  let k = ((i % period) + period) % period;
  if (k >= length) k = period - k;
  return k;
}

/**
 * The model's input: log(1 + 1000·mel) of the magnitude spectrum, frames × MEL_BINS, row by row. The STFT is centred (reflect padding
 * of half a window at each end), uses a periodic Hann window and is divided by √N_FFT, and `filterbank` is the (N_FFT/2+1) × MEL_BINS
 * matrix the model ships with, row by row.
 */
export function logMel(audio: Float32Array, filterbank: Float32Array): { frames: number; data: Float32Array } {
  const bins = N_FFT / 2 + 1;
  if (filterbank.length !== bins * MEL_BINS) throw new Error("The mel filterbank has the wrong size.");
  const frames = Math.floor(audio.length / HOP) + 1;
  const data = new Float32Array(frames * MEL_BINS);
  const window = hann(N_FFT);
  const re = new Float64Array(N_FFT);
  const im = new Float64Array(N_FFT);
  const magnitude = new Float64Array(bins);
  const scale = 1 / Math.sqrt(N_FFT);
  for (let frame = 0; frame < frames; frame++) {
    const start = frame * HOP - N_FFT / 2;
    for (let n = 0; n < N_FFT; n++) {
      re[n] = (audio.length ? audio[reflect(start + n, audio.length)] : 0) * window[n];
      im[n] = 0;
    }
    fft(re, im);
    for (let k = 0; k < bins; k++) magnitude[k] = Math.hypot(re[k], im[k]) * scale;
    const row = frame * MEL_BINS;
    for (let m = 0; m < MEL_BINS; m++) {
      let sum = 0;
      for (let k = 0; k < bins; k++) sum += magnitude[k] * filterbank[k * MEL_BINS + m];
      data[row + m] = Math.log1p(1000 * sum);
    }
  }
  return { frames, data };
}

/**
 * Where each window starts, in frames. Windows step by CHUNK − 2·BORDER so the kept middles meet; the first starts BORDER frames before
 * the song, and the last is moved back to end BORDER frames past the song, so no window is mostly padding.
 */
export function windowStarts(frames: number): number[] {
  const step = CHUNK - 2 * BORDER;
  const starts: number[] = [];
  for (let start = -BORDER; start < frames - BORDER; start += step) starts.push(start);
  if (frames > step) starts[starts.length - 1] = frames - (CHUNK - BORDER);
  return starts;
}

/** The scores the model gives for one window of CHUNK frames. */
export interface WindowScores {
  beat: Float32Array;
  downbeat: Float32Array;
}

/** Runs the model on one window (CHUNK × MEL_BINS). */
export type RunWindow = (spect: Float32Array) => Promise<WindowScores>;

/**
 * Runs the model over the whole spectrogram, one window at a time, and joins the windows: each keeps its middle (BORDER frames off each
 * end), and where two windows overlap the earlier one wins. Frames outside the song are zero (silence in log-mel).
 */
export async function scoreFrames(
  spect: { frames: number; data: Float32Array },
  run: RunWindow,
  cancelled: () => boolean = () => false,
): Promise<WindowScores> {
  const beat = new Float32Array(spect.frames).fill(-1000);
  const downbeat = new Float32Array(spect.frames).fill(-1000);
  const filled = new Uint8Array(spect.frames);
  for (const start of windowStarts(spect.frames)) {
    if (cancelled()) throw new Error("Beat tracking was cancelled.");
    const window = new Float32Array(CHUNK * MEL_BINS);
    const from = Math.max(0, start);
    const to = Math.min(spect.frames, start + CHUNK);
    if (to > from) window.set(spect.data.subarray(from * MEL_BINS, to * MEL_BINS), (from - start) * MEL_BINS);
    const scores = await run(window);
    for (let i = BORDER; i < CHUNK - BORDER; i++) {
      const frame = start + i;
      if (frame < 0 || frame >= spect.frames || filled[frame]) continue;
      beat[frame] = scores.beat[i];
      downbeat[frame] = scores.downbeat[i];
      filled[frame] = 1;
    }
  }
  return { beat, downbeat };
}

/** Frames whose score is above PEAK_THRESHOLD and the highest within PEAK_KERNEL frames, with peaks DEDUPLICATE_WIDTH apart merged. */
export function pickPeaks(scores: Float32Array): number[] {
  const half = Math.floor(PEAK_KERNEL / 2);
  const peaks: number[] = [];
  for (let i = 0; i < scores.length; i++) {
    if (!(scores[i] > PEAK_THRESHOLD)) continue;
    let highest = true;
    for (let j = Math.max(0, i - half); j <= Math.min(scores.length - 1, i + half); j++) {
      if (scores[j] > scores[i]) {
        highest = false;
        break;
      }
    }
    if (highest) peaks.push(i);
  }
  // Equal neighbouring scores both count as maxima; they become one peak at their mean position.
  const merged: number[] = [];
  let position = peaks[0];
  let count = 1;
  for (let k = 1; k < peaks.length; k++) {
    if (peaks[k] - position <= DEDUPLICATE_WIDTH) {
      count++;
      position += (peaks[k] - position) / count;
    } else {
      merged.push(position);
      position = peaks[k];
      count = 1;
    }
  }
  if (peaks.length) merged.push(position);
  return merged;
}

/** Beat and downbeat times in seconds. Every downbeat is one of the beats: each is moved to the nearest beat. */
export interface ModelBeats {
  beats: number[];
  downbeats: number[];
}

/** Turns the frame scores into beat times, and downbeats snapped to the nearest beat. */
export function beatsFromScores(scores: WindowScores): ModelBeats {
  const beats = pickPeaks(scores.beat).map((frame) => frame / FPS);
  const downbeats = new Set<number>();
  for (const frame of pickPeaks(scores.downbeat)) {
    const time = frame / FPS;
    let nearest = -1;
    for (const beat of beats) if (nearest < 0 || Math.abs(beat - time) < Math.abs(nearest - time)) nearest = beat;
    if (nearest >= 0) downbeats.add(nearest);
  }
  return { beats, downbeats: [...downbeats].sort((a, b) => a - b) };
}

/** The whole tracker: resample the mono mix, build the spectrogram, run the model window by window and pick the beats. */
export async function trackWithModel(
  mono: Float32Array,
  sampleRate: number,
  filterbank: Float32Array,
  run: RunWindow,
  cancelled?: () => boolean,
): Promise<ModelBeats> {
  const spect = logMel(resample(mono, sampleRate), filterbank);
  return beatsFromScores(await scoreFrames(spect, run, cancelled));
}
