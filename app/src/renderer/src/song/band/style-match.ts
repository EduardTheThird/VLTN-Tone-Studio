import { audioSeconds, type SongRange } from "../range";
import type { PcmAudio } from "../types";
import { onsetStrength, type BeatGrid } from "./beat-grid";
import { KICK, SIDE_STICK, SNARE } from "./note";
import { STYLE_IDS, STYLES, type Energy, type StyleId } from "./styles";
import { withMeasuredPatterns } from "./styles/measured";
import { playsAt } from "./styles/types";
import { barEnd, barSpans, beatSpan } from "./timing";

export interface RhythmAccent {
  /** Song time, in seconds. */
  time: number;
  weight: number;
}

export interface StyleMatch {
  style: StyleId;
  score: number;
}

export interface StyleMatches {
  drums: StyleMatch[];
  bass: StyleMatch[];
}

const MIN_ACCENTS = 3;
const MAX_ACCENTS = 192;
const SLOTS = 48; // A common grid for eighths, sixteenths and triplets.
const MIN_SEPARATION = 0.055;

/** Reads distinct guitar attacks in the already-decoded passage. */
export function guitarAccents(audio: PcmAudio, start: number): RhythmAccent[] {
  let peak = 0;
  for (const channel of audio.channels) {
    for (const sample of channel) peak = Math.max(peak, Math.abs(sample));
  }
  if (peak < 0.001 || audioSeconds(audio) < 0.15) return [];
  const { onset, frameRate } = onsetStrength([audio], audio.sampleRate);
  const maxima: RhythmAccent[] = [];
  for (let frame = 1; frame < onset.length - 1; frame++) {
    const weight = onset[frame];
    if (weight > 0 && weight > onset[frame - 1] && weight >= onset[frame + 1]) maxima.push({ time: start + frame / frameRate, weight });
  }
  maxima.sort((a, b) => b.weight - a.weight);
  const limit = (maxima[0]?.weight ?? 0) * 0.13;
  const peaks: RhythmAccent[] = [];
  for (const event of maxima) {
    if (event.weight < limit || peaks.length >= MAX_ACCENTS) break;
    if (peaks.every(({ time }) => Math.abs(event.time - time) >= MIN_SEPARATION)) peaks.push(event);
  }
  return peaks.sort((a, b) => a.time - b.time);
}

/** Folds the passage's attack positions onto one bar using the actual beat times, including drift and moved bar lines. */
function barProfile(grid: BeatGrid, range: SongRange, accents: readonly RhythmAccent[]): Float64Array | null {
  const bars = barSpans(grid);
  const profile = new Float64Array(SLOTS);
  let used = 0;
  for (const { time, weight } of accents) {
    if (!Number.isFinite(time) || !Number.isFinite(weight) || weight <= 0 || time < range.start || time >= range.end) continue;
    const bar = bars.find(({ start, beats }) => time >= grid.beats[start] && time < barEnd(grid.beats, start, beats));
    if (!bar) continue;
    const beat = grid.beats.findLastIndex((entry) => entry <= time);
    const inBeat = (time - grid.beats[beat]) / beatSpan(grid.beats, beat);
    const slot = Math.round((beat - bar.start + inBeat) * SLOTS / bar.beats) % SLOTS;
    profile[slot] += weight;
    used++;
  }
  return used >= MIN_ACCENTS ? profile : null;
}

function distance(a: number, b: number): number {
  const diff = Math.abs(a - b);
  return Math.min(diff, SLOTS - diff);
}

function proximity(a: number, b: number): number {
  const d = distance(a, b);
  return d === 0 ? 1 : d === 1 ? 0.8 : d === 2 ? 0.45 : 0;
}

/** Matches are rewarded both for covering the accents and for leaving room between them. */
function score(profile: Float64Array, notes: readonly number[], steps: number): number {
  const candidate = [...new Set(notes.map((step) => Math.round(step * SLOTS / steps) % SLOTS))];
  const accents = [...profile.entries()].filter(([, weight]) => weight > 0);
  if (!candidate.length || !accents.length) return 0;
  const weight = accents.reduce((sum, [, level]) => sum + level, 0);
  const coverage = accents.reduce((sum, [step, level]) => sum + level * Math.max(...candidate.map((point) => proximity(step, point))), 0) / weight;
  const precision = candidate.reduce((sum, point) => sum + Math.max(...accents.map(([step]) => proximity(step, point))), 0) / candidate.length;
  return coverage + precision > 0 ? 2 * coverage * precision / (coverage + precision) : 0;
}

export function matchRhythm(
  grid: BeatGrid,
  range: SongRange,
  accents: readonly RhythmAccent[],
  energy: Energy,
  busy: Energy,
  complexity: number,
  engine: number,
): StyleMatches | null {
  const profile = barProfile(grid, range, accents);
  if (!profile) return null;
  const drums: StyleMatch[] = [];
  const bass: StyleMatch[] = [];
  for (const style of STYLE_IDS) {
    const base = STYLES[style];
    const data = engine >= 4 ? withMeasuredPatterns(base) : base;
    const steps = data.meter.beatsPerBar * data.meter.stepsPerBeat;
    const sameMeter = ((grid.meter === "6/8" && style === "six-eight") || data.meter.beatsPerBar === grid.beatsPerBar) ? 0.05 : 0;
    const accentsIn = data.grooves[energy].map((groove) => groove.hits
      .filter((hit) => !hit.ghost && playsAt(hit, complexity) && [KICK, SNARE, SIDE_STICK].includes(hit.pitch))
      .map(({ step }) => step));
    const figures = data.bass.figures[busy].flatMap((figure) => figure.notes.map((bar) => bar.map(({ step }) => step)));
    drums.push({ style, score: sameMeter + Math.max(0, ...accentsIn.map((stepsIn) => score(profile, stepsIn, steps))) });
    bass.push({ style, score: sameMeter + Math.max(0, ...figures.map((stepsIn) => score(profile, stepsIn, steps))) });
  }
  const best = (matches: StyleMatch[]) => matches.sort((a, b) => b.score - a.score).slice(0, 3);
  return { drums: best(drums), bass: best(bass) };
}
