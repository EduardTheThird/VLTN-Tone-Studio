// Bass figures (spec 134): a rhythm with a degree on each note, one or two bars long. A groove or melodic section plays one figure over and
// over, so its chorus has a shape of its own instead of a root on every strong step. A figure is written as text, one token for each step
// of an even division of the bar: a dot is a rest, a number is the degree (1 root, 5 fifth, 8 octave, 3 third, 7 seventh, 6 sixth), "app"
// is an approach to the next chord's root, a ">" after a degree accents the note and an "s" makes it short. Bars are separated by "|".
// This file chooses a figure and fits it to the kick; bass.ts places its notes. Pure.

import { keyScale, variationSeed, type BandKey } from "./bass-phrases";
import { SEVENTH, THIRD, chordFifth, pitchClass } from "./chord-tones";
import type { ParsedChord } from "./harmony";
import { createRandom } from "./random";

/** The degree of a figure note: root, fifth, octave, third, seventh (the chord's own, else the key's), sixth, or an approach to the next chord's root. */
export type Degree = "1" | "5" | "8" | "3" | "7" | "6" | "app";

export interface FigureNote {
  /** Step in the bar, counted on the style's step grid from 0 at the downbeat. */
  step: number;
  degree: Degree;
  /** The note is played harder. */
  accent?: boolean;
  /** The note lasts a third of the step to the next note (funk, reggae). */
  short?: boolean;
}

export interface Figure {
  bars: 1 | 2;
  /** The notes of each bar, in step order. */
  notes: FigureNote[][];
}

/** The degrees a groove part may use: a figure with any other degree is for the melodic part. */
const GROOVE_DEGREES: readonly Degree[] = ["1", "5", "8"];

const TOKEN = /^(1|5|8|3|7|6|app)(>)?(s)?$/;

/**
 * A figure from its text. `steps` is the number of steps in the style's bar; each bar must have a token count that divides it, so a token
 * is a whole number of steps. Throws on a token it does not know, which a test of every style catches.
 */
export function figure(steps: number, ...bars: string[]): Figure {
  if (bars.length === 0) throw new RangeError("a figure needs at least one bar");
  if (bars.length > 2) throw new RangeError("a figure is one or two bars");
  const notes = bars.flatMap((text) =>
    text
      .split("|")
      .map((bar) => bar.trim().split(/\s+/))
      .map((tokens) => {
        if (steps % tokens.length !== 0) throw new RangeError(`${tokens.length} tokens do not divide ${steps} steps`);
        const each = steps / tokens.length;
        const bar: FigureNote[] = [];
        tokens.forEach((token, i) => {
          if (token === ".") return;
          const match = TOKEN.exec(token);
          if (!match) throw new RangeError(`"${token}" is not a figure token`);
          const note: FigureNote = { step: i * each, degree: match[1] as Degree };
          if (match[2]) note.accent = true;
          if (match[3]) note.short = true;
          bar.push(note);
        });
        return bar;
      }),
  );
  if (notes.length > 2) throw new RangeError("a figure is one or two bars");
  return { bars: notes.length as 1 | 2, notes };
}

/** Whether every note of the figure is a root, fifth or octave. */
export function isPlain(candidate: Figure): boolean {
  return candidate.notes.every((bar) => bar.every((note) => GROOVE_DEGREES.includes(note.degree)));
}

/** The steps a figure plays in each bar, as sets. */
function stepSets(candidate: Figure): Set<number>[] {
  return candidate.notes.map((bar) => new Set(bar.map((note) => note.step)));
}

/** Scores the steps a bar plays against a section's accents: higher is a better fit (rhythmScore in feel.ts). */
export type StepScore = (covered: ReadonlySet<number>) => number;

/** How well a figure's rhythm fits the accents of a section: the mean score over its bars. */
export function figureScore(candidate: Figure, score: StepScore): number {
  const sets = stepSets(candidate);
  return sets.reduce((sum, covered) => sum + score(covered), 0) / sets.length;
}

/**
 * The figure a section plays, chosen once for its name. A groove draws only from figures of roots, fifths and octaves, a melodic part from
 * all of them. Without clear accents the pick is seeded by the section's name, so a repeat of the name plays the same figure. With them
 * (`score` of a bar's steps against the accents) the best-scoring figure wins and the seeded order breaks ties.
 */
export function chooseFigure(figures: readonly Figure[], part: "groove" | "melodic", seed: number, name: string, score?: StepScore): Figure {
  const plain = figures.filter(isPlain);
  const pool = part === "groove" && plain.length > 0 ? plain : figures;
  const order = pool.map((_, i) => i);
  const random = createRandom(variationSeed(seed, `figure:${name}`, 0));
  // A seeded shuffle gives the tie order, so equal scores do not always pick the first figure.
  for (let i = order.length - 1; i > 0; i--) {
    const j = random.int(i + 1);
    [order[i], order[j]] = [order[j], order[i]];
  }
  if (!score) return pool[order[0]];
  const scores = pool.map((candidate) => figureScore(candidate, score));
  return pool[order.reduce((best, i) => (scores[i] > scores[best] ? i : best))];
}

/** A figure note as the bar plays it: the step, its degree and whether the kick moved it or added it. */
export interface BarNote extends FigureNote {
  /** The step is one the kick locks the bass to. */
  locked?: boolean;
}

/** How a section's bass meets the kick (spec 253). */
export const BASS_KICK_MODES = ["together", "hold", "answer", "own"] as const;
export type BassKickMode = (typeof BASS_KICK_MODES)[number];

/** True when a chord change falls between two steps, so a note moved from one to the other would cross it. */
function crosses(from: number, to: number, changes: ReadonlySet<number>): boolean {
  const low = Math.min(from, to);
  const high = Math.max(from, to);
  for (const change of changes) if (change > low && change <= high) return true;
  return false;
}

/**
 * The notes of a bar fitted to the kick. Every figure note stays. A figure note within one step of a kick moves onto it, and a kick with
 * no figure note within two steps can add a root. Style-based bass keeps its written number of notes. With `changes`, the steps where the
 * chord changes, a note is never moved across a change, so a pickup into a new chord stays a pickup.
 */
export function lockToKick(notes: readonly FigureNote[], kicks: ReadonlySet<number>, addMissingRoots = true, changes: ReadonlySet<number> = new Set()): BarNote[] {
  const placed: BarNote[] = notes.map((note) => ({ ...note }));
  for (const kick of [...kicks].sort((a, b) => a - b)) {
    const on = placed.find((note) => note.step === kick);
    if (on) {
      on.locked = true;
      continue;
    }
    const near = placed.filter((note) => !note.locked && Math.abs(note.step - kick) === 1 && !crosses(note.step, kick, changes)).sort((a, b) => a.step - b.step)[0];
    if (near) {
      near.step = kick;
      near.locked = true;
    } else if (addMissingRoots && !placed.some((note) => Math.abs(note.step - kick) <= 2)) {
      placed.push({ step: kick, degree: "1", locked: true });
    }
  }
  return placed.sort((a, b) => a.step - b.step);
}

/**
 * The kicks a bar's bass lands with, for a section's choice of how the bass meets the kick (spec 253). Land together takes every kick.
 * Hold through and Answer take only the arrivals: a kick on the bar's first step or where the chord changes. The rest are light kicks,
 * which a held note sounds over (Hold through) or the bass answers a step later (Answer).
 */
export function kickArrivals(kicks: ReadonlySet<number>, mode: BassKickMode, changes: ReadonlySet<number>): Set<number> {
  if (mode === "own") return new Set();
  if (mode === "together") return new Set(kicks);
  return new Set([...kicks].filter((kick) => kick === 0 || changes.has(kick)));
}

/**
 * Answer: a figure note on a light kick, one the bass is not landing with, moves a step later, onto the offbeat after the kick, when that
 * step is free, is inside the bar and does not cross a chord change. An arrival note stays where it is.
 */
export function answerKick(notes: readonly BarNote[], light: ReadonlySet<number>, steps: number, changes: ReadonlySet<number>): BarNote[] {
  const placed: BarNote[] = notes.map((note) => ({ ...note }));
  for (const note of placed) {
    if (note.locked || !light.has(note.step)) continue;
    const to = note.step + 1;
    if (to >= steps || light.has(to) || placed.some((other) => other.step === to) || crosses(note.step, to, changes)) continue;
    note.step = to;
  }
  return placed.sort((a, b) => a.step - b.step);
}

/**
 * The pitch class a degree plays on a chord, or null for an approach, which depends on the next chord. A chord with no third or no seventh
 * takes the key's scale note a third or seventh above its root, and the fifth when no key is known or the key has no clear third.
 */
export function degreePitchClass(degree: Degree, chord: ParsedChord, key: Pick<BandKey, "tonic" | "mode" | "noThird"> | null): number | null {
  const fifth = pitchClass(chord.root + chordFifth(chord));
  const inKey = (...intervals: number[]): number | null => {
    if (!key) return null;
    const scale = keyScale(key);
    const found = intervals.find((interval) => scale.includes(pitchClass(chord.root + interval)));
    return found === undefined ? null : pitchClass(chord.root + found);
  };
  switch (degree) {
    case "1":
    case "8":
      return chord.bass;
    case "5":
      return fifth;
    case "3": {
      const own = THIRD[chord.quality];
      if (own !== null) return pitchClass(chord.root + own);
      // In a song with no clear third, a chord without a third plays its fifth rather than a third guessed from the key (spec 254).
      return key?.noThird ? fifth : (inKey(3, 4) ?? fifth);
    }
    case "7": {
      const own = SEVENTH[chord.seventh];
      return own !== null ? pitchClass(chord.root + own) : (inKey(10, 11) ?? fifth);
    }
    case "6":
      return inKey(9, 8) ?? pitchClass(chord.root + 9);
    case "app":
      return null;
  }
}
