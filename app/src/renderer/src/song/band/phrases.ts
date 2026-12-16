// Phrase lengths shared by the bass and the drums, so the two cannot disagree about where a phrase ends. Pure.

/** Four bars a phrase, or two in a section shorter than four bars. */
export function phraseBars(sectionBars: number): number {
  return sectionBars < 4 ? 2 : 4;
}

/** Whether a bar (counted from the start of its section) closes a phrase: the last bar of a phrase, or the section's last bar. */
export function isPhraseEnd(bar: number, sectionBars: number): boolean {
  const length = phraseBars(sectionBars);
  return bar % length === length - 1 || bar === sectionBars - 1;
}

/** The engine from which a phrase end inside a section has one turnaround, by the drums or the bass, not both (spec 255). */
export const ONE_FILL_ENGINE = 5;

/** How many beats before a downbeat a sung line may start and still be a pickup into it. */
export const PICKUP_BEATS = 2;

/** Who plays the turnaround at a phrase end inside a section: the drums, the bass, or neither of them. */
export type TurnOwner = "drums" | "bass" | "neither";

/** What a section plays, as far as its turnarounds go: whether its drums play, and whether its bass plays and varies its phrases. */
export interface TurnParts {
  drums: boolean;
  bass: boolean;
}

/** The parts of a section that can play a turnaround. The bass only when it plays a part and its fills are not 0. */
export function turnParts(plan: { play: { drums: boolean; bass: boolean }; bassPart: string; fills: number }): TurnParts {
  return { drums: plan.play.drums, bass: plan.play.bass && plan.bassPart !== "rest" && plan.fills > 0 };
}

/**
 * Whether a sung line starts in the last PICKUP_BEATS beats of a bar, up to the next downbeat. `beats` are the grid's beat times, and the bar
 * is the beats from `barStart` up to `nextBar` (beat indices). `vocals` are the times sung lines start.
 */
export function sungPickup(vocals: readonly number[], beats: readonly number[], barStart: number, nextBar: number): boolean {
  if (vocals.length === 0 || nextBar <= barStart || barStart >= beats.length) return false;
  const last = Math.min(nextBar, beats.length) - 1;
  const from = beats[Math.max(barStart, nextBar - PICKUP_BEATS)] ?? beats[last];
  const step = last > 0 ? beats[last] - beats[last - 1] : 0.5;
  const to = beats[nextBar] ?? beats[last] + step;
  return vocals.some((time) => time >= from && time < to);
}

/**
 * Who plays the turnaround at the end of phrase `phrase` (counted from 0) inside a section: neither under a sung pickup, so the singer's
 * way in stays clear. With both parts playing, the drums take the first phrase of each pair and the bass the second. With one part, that part.
 * The section's last bar is not a phrase end here: its lead-in into the next section is the change, and both parts can play it. A fill
 * the performer marks on a bar plays whatever this says, so the band can still hit together on purpose.
 */
export function turnOwner(phrase: number, parts: TurnParts, pickup: boolean): TurnOwner {
  if (pickup) return "neither";
  if (parts.drums && parts.bass) return phrase % 2 === 1 ? "bass" : "drums";
  return parts.drums ? "drums" : parts.bass ? "bass" : "neither";
}
