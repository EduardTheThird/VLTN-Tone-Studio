// Which drums a song plays when it starts. A song can choose the RC-10R pedal, but the pedal only plays when the song has automatic
// RC-10R cues and the cues are armed (output connected, Send cues on). Otherwise the song's fallback drums play, so a show never starts
// with no drums. Pure, so every combination can be tested.

import { trackKey, type LibrarySong } from "@shared/song-library";
import type { Cue } from "../performance/chart";
import { hasSavedPedalRhythm } from "../performance/rhythm-runtime";
import { trackInfoOf } from "../tracks";
import { defaultPartChoices, partKeysOf, pedalFallbackOf, readPartChoices, type DrumFallback, type PartChoice, type PartChoices } from "./part-choice";

export type DrumsReason = "pedal-ready" | "no-cues" | "not-armed" | "check-pedal" | "chosen";
export interface DrumSource {
  /** What plays: the pedal, or one of the app's own drum choices. */
  plays: "pedal" | "original" | "generated" | "both";
  reason: DrumsReason;
  /**
   * Spec 214: the pedal may still be playing after losing its MIDI, so the fallback drums are held silent until the performer says it
   * stopped. `plays` names the fallback that will play then.
   */
  held?: true;
}

/** Decides the drums for one song start. `fallback` is the already defaulted fallback (see pedalFallbackOf). */
export function resolveDrums(input: {
  choice: PartChoice;
  fallback: DrumFallback;
  hasRhythmCues: boolean;
  armed: boolean;
  /** The pedal lost its MIDI while its drums played and may still be playing (spec 214). */
  pedalUncertain?: boolean;
}): DrumSource {
  const { choice, fallback, hasRhythmCues, armed, pedalUncertain = false } = input;
  if (choice !== "pedal") return { plays: choice, reason: "chosen" };
  if (!hasRhythmCues) return { plays: fallback, reason: "no-cues" };
  if (!armed && pedalUncertain) return { plays: fallback, reason: "check-pedal", held: true };
  if (!armed) return { plays: fallback, reason: "not-armed" };
  return { plays: "pedal", reason: "pedal-ready" };
}

/**
 * The drums a saved song plays when it starts with the cues armed or not, read from its tracks and options the way the session decides
 * them. Null when the song has no drums part.
 */
export function savedDrumSource(
  song: Pick<LibrarySong, "audio" | "settings">,
  options: Record<string, unknown>,
  armed: boolean,
): { choice: PartChoice; source: DrumSource } | null {
  const tracks = Object.fromEntries(song.audio.filter((track) => track.kind === "user").map((track) => [trackKey(track), trackInfoOf(track)]));
  const stems = Object.fromEntries(song.audio.filter((track) => (track.kind ?? "stem") === "stem").map((track) => [trackKey(track), true]));
  const parts = partKeysOf(tracks, stems);
  if (!parts.drums) return null;
  const choices = readPartChoices(options.partChoice, defaultPartChoices(null, parts));
  const source = resolveDrums({
    choice: choices.drums,
    fallback: pedalFallbackOf(choices, parts.drums?.generated !== undefined),
    hasRhythmCues: hasSavedPedalRhythm(song.settings),
    armed,
  });
  return { choice: choices.drums, source };
}

/** True when the song chose the pedal but its fallback drums play instead. */
export const isFallback = (choice: PartChoice, source: DrumSource): boolean => choice === "pedal" && source.plays !== "pedal";

/**
 * The cues the session sends. A song on its fallback drums sends no RC-10R rhythm cues (the load cue included), so the pedal does not
 * start its rhythm over the fallback. Any other song keeps its cues as they are, the same array, so nothing is scheduled again.
 */
export function cuesForDrums(cues: Cue[], choice: PartChoice, source: DrumSource): Cue[] {
  return isFallback(choice, source) ? cues.filter((cue) => cue.managed !== "rhythm") : cues;
}

/** The song's choices with the drums replaced by what really plays, for the mix and the mixer badges. */
export function withResolvedDrums(choices: PartChoices, source: DrumSource): PartChoices {
  // Held drums play nothing of the app's own: "pedal" is the choice that silences every drum track.
  return { ...choices, drums: source.held ? "pedal" : source.plays };
}

/** The reason the pedal could not play, as a sentence for the toast and the chip's title. Empty when it plays or was not chosen. */
export function fallbackReason(source: DrumSource, outputConnected: boolean): string {
  if (source.reason === "no-cues") return "this song has no automatic RC-10R drums";
  if (source.reason === "check-pedal") return "the RC-10R lost its MIDI while playing and may still be playing";
  if (source.reason !== "not-armed") return "";
  return outputConnected ? "Send cues off" : "output disconnected";
}

/**
 * Whether a held decision should follow the live armed state. The drums are decided while stopped and held while playing, so the
 * drum tracks never switch mid-song: the next Play decides again.
 */
export const settledArmed = (held: boolean, armed: boolean, playing: boolean): boolean => (playing ? held : armed);

/** The pre-show warning for songs that chose pedal drums while the cues are not armed. */
export function pedalDrumsOffWarning(songs: number): string {
  return songs === 1
    ? "1 song uses RC-10R drums but cues are off; it will play its fallback drums."
    : `${songs} songs use RC-10R drums but cues are off; they will play their fallback drums.`;
}

/** What the transport chip says for a song's drums, and how to colour it. */
export function drumsChip(choice: PartChoice, source: DrumSource, fallbackWhy: string): { text: string; tone: "ok" | "warn" | "neutral"; title: string } {
  const name = { pedal: "RC-10R", original: "Original", generated: "Generated", both: "Both" }[source.plays];
  if (choice !== "pedal") return { text: `Drums: ${name}`, tone: "neutral", title: "Open This song → What plays" };
  if (source.plays === "pedal") return { text: "Drums: RC-10R", tone: "ok", title: "The RC-10R plays the drums" };
  if (source.held) {
    return { text: "Drums: off until the RC-10R is silent", tone: "warn", title: `${name} drums stay off: ${fallbackWhy}. Say it is silent to use them.` };
  }
  return { text: `Drums: ${name} (fallback)`, tone: "warn", title: `RC-10R not used: ${fallbackWhy}` };
}
