// The trained chord model (spec 184): a bi-directional transformer that reads a constant-Q spectrum and gives, about eleven times a
// second, the chance of each of 170 chords (12 roots × 14 qualities, X and N). It is bundled with the app (MIT licence, models/NOTICE.md).
// This file turns audio into the model's input and its output into the chord states the decoder uses. Pure: the model call is passed in
// (chord-model-session.ts runs it with onnxruntime), so the tests can run it in Node.

import { cqtMagnitudes, CQT_BINS, CQT_RATE } from "./cqt";
import { CHORD_STATES, CHORD_TYPES } from "./chord-templates";
import { resample } from "../band/beat-model";
import type { ChromaSpan } from "./chroma";

/** The model reads windows of this many frames. */
export const MODEL_FRAMES = 108;
/** Chords the model scores per frame. */
export const MODEL_CLASSES = 170;
/** The spectrum is made in pieces of this many seconds, as in training, and each piece gives MODEL_FRAMES frames. */
export const PIECE_SECONDS = 10;
/** Seconds per model frame, as the model's own tools time them. */
export const MODEL_FRAME_SECONDS = PIECE_SECONDS / MODEL_FRAMES;
/** The mean and spread of the training set's log spectrum, which every input is scaled by. */
export const FEATURE_MEAN = -2.2279878897355596;
export const FEATURE_STD = 1.7191329394436938;

/** Runs the model on one window: MODEL_FRAMES × CQT_BINS in, MODEL_FRAMES × MODEL_CLASSES log-probabilities out. */
export type RunChordWindow = (feature: Float32Array) => Promise<Float32Array>;

/**
 * The model's input for `audio` (mono): resampled to 22.05 kHz, the log constant-Q magnitudes of each ten-second piece in turn, scaled by
 * the training statistics, and padded with zeros to whole windows. `frames` counts the frames that hold audio.
 */
export function chordModelFeatures(audio: Float32Array, sampleRate: number, tuningCents = 0): { frames: number; data: Float32Array } {
  const signal = sampleRate === CQT_RATE ? audio : resample(audio, sampleRate);
  const piece = PIECE_SECONDS * CQT_RATE;
  const parts: Float32Array[] = [];
  let frames = 0;
  for (let start = 0; start < signal.length; start += piece) {
    const part = cqtMagnitudes(signal.subarray(start, Math.min(signal.length, start + piece)), tuningCents);
    parts.push(part.data);
    frames += part.frames;
  }
  const windows = Math.max(1, Math.ceil(frames / MODEL_FRAMES));
  const data = new Float32Array(windows * MODEL_FRAMES * CQT_BINS);
  let at = 0;
  for (const part of parts) {
    for (let i = 0; i < part.length; i++) data[at + i] = (Math.log(part[i] + 1e-6) - FEATURE_MEAN) / FEATURE_STD;
    at += part.length;
  }
  return { frames, data };
}

/** The model's log-probabilities for every frame of `features`, window by window (frames × MODEL_CLASSES). */
export async function chordModelFrames(features: { frames: number; data: Float32Array }, run: RunChordWindow): Promise<Float32Array> {
  const size = MODEL_FRAMES * CQT_BINS;
  const out = new Float32Array(features.frames * MODEL_CLASSES);
  for (let window = 0; window * size < features.data.length; window++) {
    const logs = await run(features.data.slice(window * size, (window + 1) * size));
    const first = window * MODEL_FRAMES;
    const count = Math.min(MODEL_FRAMES, features.frames - first);
    if (count <= 0) break;
    out.set(logs.subarray(0, count * MODEL_CLASSES), first * MODEL_CLASSES);
  }
  return out;
}

/** The model's 14 qualities, in its order, and the chord type each is read as. Sixths and the rarer sevenths are read as their triad. */
const QUALITY_SUFFIXES = ["m", "", "dim", "aug", "m", "", "m7", "m", "maj7", "7", "dim", "dim", "sus2", "sus4"];
const QUALITIES = QUALITY_SUFFIXES.length;
/** Every model class's chord state; X (not a chord the model knows) and N (no chord) both become N. */
export const CLASS_STATES: readonly number[] = Array.from({ length: MODEL_CLASSES }, (_, c) => {
  if (c >= 12 * QUALITIES) return CHORD_STATES.length - 1;
  const root = Math.floor(c / QUALITIES);
  const type = CHORD_TYPES.findIndex((chordType) => chordType.suffix === QUALITY_SUFFIXES[c % QUALITIES]);
  return CHORD_STATES.findIndex((state) => state.root === root && state.type === type);
});

/** Below this, a state's probability counts as this, so one confident frame can never rule a state out entirely. */
export const MIN_STATE_PROBABILITY = 1e-4;

/**
 * The emission log-probabilities of every chord state for each span: the model's probabilities, summed into chord states, averaged over
 * the frames whose times fall inside the span (the nearest frame when none does), and floored. States the model has no class for, such
 * as power chords, get the floor; the caller may rename a chord afterwards.
 */
export function spanStateLogs(frameLogs: Float32Array, spans: readonly ChromaSpan[]): Float64Array[] {
  const frames = Math.floor(frameLogs.length / MODEL_CLASSES);
  return spans.map((span) => {
    let from = Math.ceil(span.start / MODEL_FRAME_SECONDS);
    let to = Math.ceil(span.end / MODEL_FRAME_SECONDS) - 1;
    if (to < from) from = to = Math.round((span.start + span.end) / 2 / MODEL_FRAME_SECONDS);
    from = Math.max(0, Math.min(frames - 1, from));
    to = Math.max(from, Math.min(frames - 1, to));
    const probabilities = new Float64Array(CHORD_STATES.length);
    for (let t = from; t <= to; t++) {
      for (let c = 0; c < MODEL_CLASSES; c++) probabilities[CLASS_STATES[c]] += Math.exp(frameLogs[t * MODEL_CLASSES + c]);
    }
    const count = to - from + 1;
    return probabilities.map((p) => Math.log(Math.max(MIN_STATE_PROBABILITY, p / count)));
  });
}
