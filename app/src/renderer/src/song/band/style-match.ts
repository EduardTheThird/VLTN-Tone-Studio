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

/** The subdivision the accents between the beats fall on: sixteenths and eighths, or triplets. */
export type HeardFeel = "straight" | "triplet" | "unclear";

export interface StyleMatches {
  drums: StyleMatch[];
  bass: StyleMatch[];
  /** The feel the accents between the beats show. */
  feel: HeardFeel;
  /** How many styles were left out because their bar has another number of beats, or their grid is the other feel. */
  leftOut: { meter: number; feel: number };
}

export interface MatchOptions {
  /** Keep styles in another meter or feel, for a player who wants to play the song another way. */
  reinterpret?: boolean;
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

/** An accent this close to the beat, as a share of the beat, belongs to neither feel. */
const ON_BEAT = 0.07;
/** An accent this close to a sixteenth or triplet position counts toward that feel. The two grids are a twelfth of a beat apart. */
const FEEL_WINDOW = 0.035;
/** One feel wins when its accents weigh at least this many times the other's, from at least MIN_FEEL_ACCENTS accents. */
const FEEL_RATIO = 2;
const MIN_FEEL_ACCENTS = 3;

function nearest(position: number, points: readonly number[]): number {
  return Math.min(...points.map((point) => Math.abs(position - point)));
}

/**
 * Whether the accents between the beats sit on sixteenths and eighths or on triplets, read from the actual beat times. A 6/8 grid
 * is compound already, and accents on the beat say nothing, so both give "unclear" unless the off-beats agree clearly.
 */
export function heardFeel(grid: BeatGrid, range: SongRange, accents: readonly RhythmAccent[]): HeardFeel {
  if (grid.meter === "6/8") return "unclear";
  const tally = { straight: { weight: 0, count: 0 }, triplet: { weight: 0, count: 0 } };
  for (const { time, weight } of accents) {
    if (!Number.isFinite(time) || !Number.isFinite(weight) || weight <= 0 || time < range.start || time >= range.end) continue;
    const beat = grid.beats.findLastIndex((entry) => entry <= time);
    if (beat < 0 || beat >= grid.beats.length - 1) continue;
    const inBeat = (time - grid.beats[beat]) / beatSpan(grid.beats, beat);
    if (inBeat < ON_BEAT || inBeat > 1 - ON_BEAT) continue;
    const straight = nearest(inBeat, [0.25, 0.5, 0.75]);
    const triplet = nearest(inBeat, [1 / 3, 2 / 3]);
    const side = straight <= FEEL_WINDOW && straight < triplet ? tally.straight : triplet <= FEEL_WINDOW && triplet < straight ? tally.triplet : null;
    if (!side) continue;
    side.weight += weight;
    side.count++;
  }
  const wins = (a: typeof tally.straight, b: typeof tally.straight) => a.count >= MIN_FEEL_ACCENTS && a.weight >= FEEL_RATIO * b.weight;
  return wins(tally.straight, tally.triplet) ? "straight" : wins(tally.triplet, tally.straight) ? "triplet" : "unclear";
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
  { reinterpret = false }: MatchOptions = {},
): StyleMatches | null {
  const profile = barProfile(grid, range, accents);
  if (!profile) return null;
  const feel = heardFeel(grid, range, accents);
  const leftOut = { meter: 0, feel: 0 };
  const candidates = STYLE_IDS.flatMap((style) => {
    const base = STYLES[style];
    const data = engine >= 4 ? withMeasuredPatterns(base) : base;
    const sameMeter = (grid.meter === "6/8" && style === "six-eight") || (grid.meter !== "6/8" && data.meter.beatsPerBar === grid.beatsPerBar);
    // A straight feel rules out a triplet grid. A triplet feel keeps straight styles, which can follow it with Swing.
    const sameFeel = !(feel === "straight" && data.meter.stepsPerBeat === 3);
    if (!reinterpret && !sameMeter) {
      leftOut.meter++;
      return [];
    }
    if (!reinterpret && !sameFeel) {
      leftOut.feel++;
      return [];
    }
    const drums = data.grooves[energy].map((groove) => groove.hits
      .filter((hit) => !hit.ghost && playsAt(hit, complexity) && [KICK, SNARE, SIDE_STICK].includes(hit.pitch))
      .map(({ step }) => step));
    const bass = data.bass.figures[busy].flatMap((figure) => figure.notes.map((bar) => bar.map(({ step }) => step)));
    return [{ style, steps: data.meter.beatsPerBar * data.meter.stepsPerBeat, bonus: sameMeter ? 0.05 : 0, drums, bass }];
  });
  // Every style is scored on the same number of patterns, its own first ones, so a style with more patterns gets no more tries.
  const fewest = (part: "drums" | "bass") => Math.min(...candidates.map((entry) => entry[part].length).filter((count) => count > 0));
  const rank = (part: "drums" | "bass") => {
    const count = fewest(part);
    return candidates
      .map(({ style, steps, bonus, ...patterns }) => ({
        style,
        score: bonus + Math.max(0, ...patterns[part].slice(0, count).map((stepsIn) => score(profile, stepsIn, steps))),
      }))
      .sort((a, b) => b.score - a.score)
      .slice(0, 3);
  };
  return { drums: rank("drums"), bass: rank("bass"), feel, leftOut };
}

const styles = (count: number) => (count === 1 ? "1 style" : `${count} styles`);

/** One line on the feel the accents show and the styles left out, for the list of matches. Empty when there is nothing to say. */
export function matchNote({ drums, bass, feel, leftOut }: StyleMatches): string {
  const parts: string[] = [];
  if (feel === "straight") parts.push("Straight feel heard.");
  if (feel === "triplet") parts.push("Triplet feel heard. A straight style follows it with Swing.");
  const gone = [
    leftOut.meter > 0 ? `${styles(leftOut.meter)} with another number of beats in a bar` : "",
    leftOut.feel > 0 ? `${leftOut.feel === 1 ? "1 triplet style" : `${leftOut.feel} triplet styles`}` : "",
  ].filter(Boolean);
  if (!drums.length && !bass.length) parts.push("No style plays this many beats in a bar. Include other meters and feels to compare them anyway.");
  else if (gone.length) parts.push(`Left out ${gone.join(" and ")}.`);
  return parts.join(" ");
}
