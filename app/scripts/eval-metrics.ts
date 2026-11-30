// The accuracy measures of the analysis scoreboard (spec 180). Pure functions: each takes the truth and the app's reading and returns a
// score, so the scoreboard script only loads files and prints. The measures follow the usual music information retrieval conventions:
// the weighted key score, tempo within 4% (and at a related metrical level), beat F-measure at ±70 ms, chord overlap weighted by duration,
// section boundary F-measure, and lyric line timing error.

import { parseChordName } from "@/song/band/harmony";

export type KeyRelation = "correct" | "fifth" | "relative" | "parallel" | "wrong";

export interface KeyName {
  tonic: number;
  mode: "major" | "minor";
}

/** The weight each key relation scores, as in the common weighted key score. */
export const KEY_WEIGHTS: Record<KeyRelation, number> = { correct: 1, fifth: 0.5, relative: 0.3, parallel: 0.2, wrong: 0 };

const NOTES: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** Reads a key such as `F# minor` or `Bb major`. Null for anything else. */
export function parseKeyName(text: string): KeyName | null {
  const match = /^([A-G])(#|b)?\s+(major|minor)$/.exec(text.trim());
  if (!match) return null;
  const shift = match[2] === "#" ? 1 : match[2] === "b" ? -1 : 0;
  return { tonic: (NOTES[match[1]] + shift + 12) % 12, mode: match[3] as "major" | "minor" };
}

/** How the estimated key relates to the true one. A fifth is the estimate a fifth above the truth, in the same mode. */
export function keyRelation(truth: KeyName, estimate: KeyName): KeyRelation {
  const up = (estimate.tonic - truth.tonic + 12) % 12;
  if (truth.mode === estimate.mode) {
    if (up === 0) return "correct";
    if (up === 7) return "fifth";
    return "wrong";
  }
  if (up === 0) return "parallel";
  // The relative major is three semitones above the minor tonic; the relative minor three below the major tonic.
  if ((truth.mode === "minor" && up === 3) || (truth.mode === "major" && up === 9)) return "relative";
  return "wrong";
}

export type TempoRelation = "correct" | "double" | "half" | "triple" | "third" | "wrong";

/** Whether the estimated tempo is within `tolerance` (4% by default) of the true one, or of a related metrical level. */
export function tempoRelation(truth: number, estimate: number, tolerance = 0.04): TempoRelation {
  const levels: [TempoRelation, number][] = [
    ["correct", 1],
    ["double", 2],
    ["half", 0.5],
    ["triple", 3],
    ["third", 1 / 3],
  ];
  for (const [relation, factor] of levels) {
    if (Math.abs(estimate - truth * factor) <= truth * factor * tolerance) return relation;
  }
  return "wrong";
}

/**
 * The F-measure of `estimated` event times against `reference` times within `window` seconds. Each reference event matches at most one
 * estimated event, nearest first. Both empty scores 1; one empty scores 0.
 */
export function eventF(reference: readonly number[], estimated: readonly number[], window: number): number {
  if (reference.length === 0 && estimated.length === 0) return 1;
  if (reference.length === 0 || estimated.length === 0) return 0;
  const pairs: [number, number, number][] = [];
  for (let r = 0; r < reference.length; r++) {
    for (let e = 0; e < estimated.length; e++) {
      const distance = Math.abs(reference[r] - estimated[e]);
      if (distance <= window) pairs.push([distance, r, e]);
    }
  }
  pairs.sort((a, b) => a[0] - b[0]);
  const usedReference = new Set<number>();
  const usedEstimate = new Set<number>();
  let hits = 0;
  for (const [, r, e] of pairs) {
    if (usedReference.has(r) || usedEstimate.has(e)) continue;
    usedReference.add(r);
    usedEstimate.add(e);
    hits++;
  }
  const precision = hits / estimated.length;
  const recall = hits / reference.length;
  return precision + recall === 0 ? 0 : (2 * precision * recall) / (precision + recall);
}

/** Beat F-measure with the usual ±70 ms window. */
export const beatF = (reference: readonly number[], estimated: readonly number[]): number => eventF(reference, estimated, 0.07);

/** A chord at a time. It lasts until the next one, and the last until the song's end. */
export interface TimedChord {
  time: number;
  name: string;
}

export type ChordMeasure = "root" | "majmin" | "sevenths";

/**
 * A chord's label under a measure, or null when the reference chord has no label under it (it is left out of the score) or the name is
 * no chord. `root` keeps the root only, so a power chord counts. `majmin` keeps major and minor triads; `sevenths` also keeps maj7, 7
 * and m7. A slash bass is ignored.
 */
export function chordLabel(name: string, measure: ChordMeasure): string | null {
  const chord = parseChordName(name);
  if (!chord) return null;
  if (measure === "root") return String(chord.root);
  if (chord.quality !== "major" && chord.quality !== "minor") return null;
  const triad = `${chord.root}:${chord.quality === "major" ? "maj" : "min"}`;
  if (measure === "majmin") return triad;
  if (chord.seventh === "none") return triad;
  if (chord.seventh === "maj7" && chord.quality === "major") return `${chord.root}:maj7`;
  if (chord.seventh === "dom7" && chord.quality === "major") return `${chord.root}:7`;
  if (chord.seventh === "min7" && chord.quality === "minor") return `${chord.root}:min7`;
  return null;
}

/** The chord sounding at `time`: the last one at or before it, or null before the first. */
function chordAt(chords: readonly TimedChord[], time: number): string | null {
  let current: string | null = null;
  for (const chord of chords) {
    if (chord.time > time) break;
    current = chord.name;
  }
  return current;
}

/**
 * The share of the time the reference has a chord with a label under `measure` in which the estimate has the same label, from the first
 * reference chord to `end`. Estimated chords with no label under the measure count as wrong. Null when nothing in the reference is scored.
 */
export function chordAccuracy(reference: readonly TimedChord[], estimated: readonly TimedChord[], end: number, measure: ChordMeasure): number | null {
  const sortedReference = [...reference].sort((a, b) => a.time - b.time);
  const sortedEstimate = [...estimated].sort((a, b) => a.time - b.time);
  const cuts = [...new Set([...sortedReference.map((c) => c.time), ...sortedEstimate.map((c) => c.time), end])]
    .filter((time) => time <= end)
    .sort((a, b) => a - b);
  let scored = 0;
  let right = 0;
  for (let i = 0; i + 1 < cuts.length; i++) {
    const span = cuts[i + 1] - cuts[i];
    const truthName = chordAt(sortedReference, cuts[i]);
    const truthLabel = truthName === null ? null : chordLabel(truthName, measure);
    if (truthLabel === null) continue;
    scored += span;
    const estimateName = chordAt(sortedEstimate, cuts[i]);
    if (estimateName !== null && chordLabel(estimateName, measure) === truthLabel) right += span;
  }
  return scored > 0 ? right / scored : null;
}

/** Section boundary F-measure: the boundaries are the section starts after the first, matched within `window` seconds. */
export function boundaryF(reference: readonly number[], estimated: readonly number[], window: number): number {
  const inner = (starts: readonly number[]) => [...starts].sort((a, b) => a - b).slice(1);
  return eventF(inner(reference), inner(estimated), window);
}

/** A lyric line and its start time. */
export interface TimedLine {
  time: number;
  text: string;
}

const words = (text: string): string[] =>
  text
    .toLowerCase()
    .replace(/[’']/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(" ")
    .filter(Boolean);

/**
 * The median absolute error, in seconds, of the estimated start of each reference line. Lines are paired in order by their words: each
 * reference line takes the next unused estimated line with the same words. Unpaired lines are not scored. Null when none pair.
 */
export function lyricLineError(reference: readonly TimedLine[], estimated: readonly TimedLine[]): number | null {
  const errors: number[] = [];
  let from = 0;
  for (const line of reference) {
    const key = words(line.text).join(" ");
    if (!key) continue;
    const index = estimated.findIndex((other, i) => i >= from && words(other.text).join(" ") === key);
    if (index < 0) continue;
    errors.push(Math.abs(estimated[index].time - line.time));
    from = index + 1;
  }
  if (errors.length === 0) return null;
  errors.sort((a, b) => a - b);
  const middle = Math.floor(errors.length / 2);
  return errors.length % 2 ? errors[middle] : (errors[middle - 1] + errors[middle]) / 2;
}

/** Word error rate of `hypothesis` against `reference`: word edits (substitutions, deletions, insertions) over the reference words. */
export function wordErrorRate(reference: string, hypothesis: string): number {
  const ref = words(reference);
  const hyp = words(hypothesis);
  if (ref.length === 0) return hyp.length === 0 ? 0 : 1;
  let previous = Array.from({ length: hyp.length + 1 }, (_, j) => j);
  for (let i = 1; i <= ref.length; i++) {
    const row = [i];
    for (let j = 1; j <= hyp.length; j++) {
      row[j] = Math.min(previous[j] + 1, row[j - 1] + 1, previous[j - 1] + (ref[i - 1] === hyp[j - 1] ? 0 : 1));
    }
    previous = row;
  }
  return previous[hyp.length] / ref.length;
}
