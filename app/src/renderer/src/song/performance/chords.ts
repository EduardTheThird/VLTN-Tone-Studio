import { chromaFrames, type ChromaSpan } from "../analysis/chroma";
import { CHORD_STATES, CHORD_TYPES, chordNameOf, chordScores } from "../analysis/chord-templates";
import { decodeChordLogs, decodeChords, diatonicStates } from "../analysis/chord-hmm";
import { chordModelFeatures, chordModelFrames, spanStateLogs, type RunChordWindow } from "../analysis/chord-model";
import type { PcmAudio } from "../types";
import { keyFromChroma } from "./key";

export interface Chord {
  time: number;
  name: string;
  confidence: number;
}

/**
 * What the chord detector reads. `harmony` carries the chords (guitar, piano and the other stems, or the mix); `bass` is the bass stem
 * when it has a signal; `beats` are the beat times of the song's grid, when one is known, and the chords then change only on beats.
 * `key` is the song's key name (such as "A minor") when one is known; without it the key is estimated from the harmony.
 */
export interface ChordsInput {
  harmony: PcmAudio;
  /** The audio `harmony` is the sum of, in order. Background analysis reads these instead, so they can share copies with a key estimate. */
  harmonyParts?: readonly PcmAudio[];
  bass: PcmAudio | null;
  beats: number[] | null;
  key?: string | null;
}

/** Without a beat grid, the chords are read on a fixed hop of this many seconds. */
export const HOP_SECONDS = 0.25;

/**
 * The spans the chords are read over: beat to beat when the song has a grid (with the time before the first beat as one span), else
 * `HOP_SECONDS` steps. Each span's start is the time its chord is given.
 */
export function chordFrameSpans(beats: readonly number[] | null, duration: number): ChromaSpan[] {
  if (beats && beats.length >= 2) {
    const spans: ChromaSpan[] = [];
    if (beats[0] > 0) spans.push({ start: 0, end: beats[0] });
    beats.forEach((start, i) => spans.push({ start, end: i + 1 < beats.length ? beats[i + 1] : duration }));
    return spans.filter((span) => span.end > span.start && span.start < duration);
  }
  const spans: ChromaSpan[] = [];
  for (let start = 0; start < duration; start += HOP_SECONDS) spans.push({ start, end: Math.min(duration, start + HOP_SECONDS) });
  return spans;
}

/**
 * The chords of a song: one state per span (see `chordFrameSpans`), decoded over the whole song so a chord holds across noisy spans and
 * changes where the music changes. The key prior uses the given key, or else the key the harmony estimates when that estimate is strong.
 * Runs of one chord are merged, and each chord is timed at the start of its first span.
 */
export function detectChords(input: ChordsInput): Chord[] {
  const spans = spansOf(input);
  if (!spans.length) return [];
  const { treble, bass } = chromaFrames(input.harmony, spans, input.bass);
  const scores = spans.map((_, i) => chordScores(treble[i], bass ? bass[i] : null));
  const key = input.key ?? estimatedKey(treble);
  const { path, posterior } = decodeChords(scores, diatonicStates(key));
  return runsOf(spans, path, posterior, bass);
}

/**
 * The chords of a song as the trained chord model hears them (spec 184): the model's chord probabilities on each span take the place of
 * the templates' scores, and the same decoder, key prior, slash basses and merging follow. The model has no power chords, so a major or
 * minor run whose third is missing is named a power chord when the templates say so.
 */
export async function detectChordsWithModel(input: ChordsInput, run: RunChordWindow): Promise<Chord[]> {
  const spans = spansOf(input);
  if (!spans.length) return [];
  const { treble, bass, tuningCents } = chromaFrames(input.harmony, spans, input.bass);
  const features = chordModelFeatures(monoOf(input.harmony), input.harmony.sampleRate, tuningCents);
  const emissions = spanStateLogs(await chordModelFrames(features, run), spans);
  const key = input.key ?? estimatedKey(treble);
  const { path, posterior } = decodeChordLogs(emissions, diatonicStates(key));
  return runsOf(spans, path, posterior, bass, treble);
}

function spansOf(input: ChordsInput): ChromaSpan[] {
  const duration = (input.harmony.channels[0]?.length ?? 0) / input.harmony.sampleRate;
  return chordFrameSpans(input.beats, duration);
}

/** The mean of the audio's channels. */
function monoOf(audio: PcmAudio): Float32Array {
  const channels = audio.channels;
  if (channels.length === 1) return channels[0];
  const mono = new Float32Array(channels[0]?.length ?? 0);
  for (const channel of channels) for (let i = 0; i < mono.length; i++) mono[i] += channel[i] / channels.length;
  return mono;
}

/** The key the song's harmony points to, when the estimate is strong. Null otherwise, so the key prior is left out. */
function estimatedKey(treble: readonly Float32Array[]): string | null {
  const mean = new Float64Array(12);
  for (const chroma of treble) for (let i = 0; i < 12; i++) mean[i] += chroma[i];
  const estimate = keyFromChroma(mean);
  return estimate?.confidence === "strong" ? estimate.name : null;
}

const POWER_TYPE = CHORD_TYPES.findIndex((type) => type.suffix === "5");
/** The third of each triad type the model names, in semitones above the root. */
const TRIAD_THIRDS = new Map([
  [CHORD_TYPES.findIndex((type) => type.suffix === ""), 4],
  [CHORD_TYPES.findIndex((type) => type.suffix === "m"), 3],
]);
/**
 * A major or minor chord is a power chord when its third has less than this share of the louder of its root and fifth. An open or barre
 * chord's single third measured about 0.4 to 0.5 on strummed test chords, a power chord about 0.1, or 0.2 with distortion's harmonics.
 */
export const POWER_THIRD_SHARE = 0.3;

/** The state to name a run by: a major or minor state becomes the power chord on its root when `treble` barely has its third. */
export function withPowerChord(state: number, treble: ArrayLike<number>): number {
  const { root, type } = CHORD_STATES[state];
  const third = TRIAD_THIRDS.get(type);
  if (third === undefined) return state;
  const frame = Math.max(treble[root], treble[(root + 7) % 12]);
  if (!frame || treble[(root + third) % 12] >= POWER_THIRD_SHARE * frame) return state;
  return CHORD_STATES.findIndex((candidate) => candidate.root === root && candidate.type === POWER_TYPE);
}

/**
 * Merges the spans that share a state into chords. A chord is timed at its first span, and its confidence is the mean of its spans.
 * With `treble`, a major or minor run may be named a power chord (see `withPowerChord`).
 */
function runsOf(
  spans: readonly ChromaSpan[],
  path: readonly number[],
  posterior: readonly number[],
  bass: readonly Float32Array[] | null,
  treble: readonly Float32Array[] | null = null,
): Chord[] {
  const chords: Chord[] = [];
  for (let start = 0; start < path.length; ) {
    let end = start;
    while (end + 1 < path.length && path[end + 1] === path[start]) end++;
    const run = end - start + 1;
    // The slash bass is read from the mean bass chroma of the run, so one stray bass note does not rename the chord.
    let meanBass: Float64Array | null = null;
    if (bass) {
      meanBass = new Float64Array(12);
      for (let t = start; t <= end; t++) for (let i = 0; i < 12; i++) meanBass[i] += bass[t][i] / run;
    }
    let state = path[start];
    if (treble) {
      const meanTreble = new Float64Array(12);
      for (let t = start; t <= end; t++) for (let i = 0; i < 12; i++) meanTreble[i] += treble[t][i] / run;
      state = withPowerChord(state, meanTreble);
    }
    const confidence = posterior.slice(start, end + 1).reduce((a, b) => a + b, 0) / run;
    const name = chordNameOf(CHORD_STATES[state], meanBass);
    // A major and a minor run next to each other can both turn out to be the same power chord: they are one chord.
    if (chords.at(-1)?.name !== name) chords.push({ time: spans[start].start, name, confidence });
    start = end + 1;
  }
  return chords;
}
