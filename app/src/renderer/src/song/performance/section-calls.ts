import type { GuideSlot } from "@shared/host/click-samples";
import type { BeatGrid } from "../band/beat-grid";
import type { Section } from "./sections";

/*
 * Spoken section calls (spec 230): the performer's own recording of a word such as "Chorus", played on the private click output one bar
 * before each section of that kind starts. Pure. The calls sit on the click's own beats, so the player plays a call only when the timeline
 * really reaches that beat: a jump or a seek past it skips the call, and a call is never spoken for a section that is not coming.
 */

/** The kind of call a section takes from its name, or null when the name says nothing the calls cover. */
export function callKind(name: string): GuideSlot | null {
  // "Verse2" is a verse: a number written against the word is set apart first.
  const text = name.toLocaleLowerCase().replace(/(\p{L})(\d)/gu, "$1 $2");
  if (/\bpre[- ]?chorus\b/.test(text)) return "guide-pre";
  // A post-chorus comes after the chorus, so calling "Chorus" there would send the band the wrong way.
  if (/\bpost[- ]?chorus\b/.test(text)) return null;
  if (/\b(chorus|refrain|hook)\b/.test(text)) return "guide-chorus";
  if (/\bverse\b/.test(text)) return "guide-verse";
  if (/\b(bridge|middle 8|middle eight)\b/.test(text)) return "guide-bridge";
  if (/\b(solo|instrumental)\b/.test(text)) return "guide-solo";
  if (/\bintro\b/.test(text)) return "guide-intro";
  if (/\b(outro|ending|coda)\b/.test(text)) return "guide-outro";
  return null;
}

export interface SectionCall {
  /** The song time of the beat the call starts on, the same time the click plays that beat. */
  time: number;
  kind: GuideSlot;
  /** The section the call is for. */
  sectionId: string;
}

/** The beat the click plays nearest `time`, as an index and its song time, or null when no beat is within half a beat. */
function beatNear(time: number, grid: BeatGrid | undefined, firstBeat: number, interval: number): number | null {
  if (grid && grid.beats.length > 1) {
    let best = -1;
    let gap = Infinity;
    grid.beats.forEach((beat, index) => {
      if (Math.abs(beat - time) < gap) {
        gap = Math.abs(beat - time);
        best = index;
      }
    });
    const step = best > 0 ? grid.beats[best] - grid.beats[best - 1] : grid.beats[1] - grid.beats[0];
    return gap <= step / 2 ? best : null;
  }
  if (!(interval > 0)) return null;
  return Math.round((time - firstBeat) / interval);
}

/**
 * The calls for a song: one for each section whose name gives a kind, `leadBeats` click beats before the section starts. A section that
 * starts before there is room for the lead, the song's first section for one, gets no call: the count-in covers it.
 */
export function sectionCalls(
  sections: readonly Section[],
  leadBeats: number,
  grid: BeatGrid | undefined,
  firstBeat: number,
  interval: number,
): SectionCall[] {
  const calls: SectionCall[] = [];
  for (const section of [...sections].sort((a, b) => a.start - b.start)) {
    const kind = callKind(section.name);
    if (!kind) continue;
    const beat = beatNear(section.start, grid, firstBeat, interval);
    if (beat === null || beat - leadBeats < 0) continue;
    const time = grid && grid.beats.length > 1 ? grid.beats[beat - leadBeats] : firstBeat + (beat - leadBeats) * interval;
    if (time < 0) continue;
    calls.push({ time, kind, sectionId: section.id });
  }
  return calls;
}
