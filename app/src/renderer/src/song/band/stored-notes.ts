import type { BandPart, PartToggles } from "./arrangement";
// The notes of the last Generate, kept in the song's options so the Band dialog can draw them again when the song is reopened. A note is
// stored as a tuple to keep a five-minute song near 60 KB of JSON. Reads are defensive: anything malformed gives no notes.

import type { LearnedDrumsReport } from "./drum-transcribe";
import type { NoteEvent } from "./note";
import { parsePartSources, type PartSources } from "./part-sources";

/** [time in ms, pitch, velocity, duration in ms, flags]. Flags encode the playing techniques below. */
export type StoredNote = [number, number, number, number, number];

export const FLAG_DEAD = 1;
export const FLAG_SLIDE = 2;
const FLAG_STACCATO = 4;
const FLAG_RIM = 8;
const FLAG_LEGATO = 16;
const FLAG_SHORT_RELEASE = 32;
const FLAG_SHAKE = 64;
const FLAG_BACK = 128;
const MAX_FLAGS = FLAG_DEAD | FLAG_SLIDE | FLAG_STACCATO | FLAG_RIM | FLAG_LEGATO | FLAG_SHORT_RELEASE | FLAG_SHAKE | FLAG_BACK;
/** The most notes of one part that are kept, so a damaged entry cannot grow without limit. */
export const MAX_STORED_NOTES = 20000;

/** The notes of one Generate, with the rules and seed they were made with. */
export interface BandNotes {
  engine: number;
  seed: number;
  drums: StoredNote[];
  bass: StoredNote[];
  keys?: StoredNote[];
  synth?: StoredNote[];
  learnedDrums?: LearnedDrumsReport[];
  detectedStops?: number[];
  /** Where each bar of the drums and bass came from (spec 249). */
  sources?: PartSources;
}

/** A slide's distance is not kept: the part view only draws that a note slides. */
const SLIDE_SEMITONES = 1;

/** The stored form of notes, rounded to the millisecond. */
export function toStoredNotes(notes: readonly NoteEvent[]): StoredNote[] {
  return notes.map((note) => [
    Math.round(note.time * 1000),
    note.pitch,
    Math.round(note.velocity),
    Math.round(note.duration * 1000),
    (note.dead ? FLAG_DEAD : 0) | (note.slideFrom !== undefined ? FLAG_SLIDE : 0) | (note.staccato ? FLAG_STACCATO : 0) |
      (note.rim ? FLAG_RIM : 0) | (note.articulation === "legato" ? FLAG_LEGATO : 0) |
      (note.articulation === "staccato" ? FLAG_SHORT_RELEASE : 0) | (note.stroke === "shake" ? FLAG_SHAKE : note.stroke === "back" ? FLAG_BACK : 0),
  ]);
}

/** The notes of stored tuples, in song seconds. */
export function fromStoredNotes(stored: readonly StoredNote[]): NoteEvent[] {
  return stored.map(([time, pitch, velocity, duration, flags]) => {
    const note: NoteEvent = { time: time / 1000, pitch, velocity, duration: duration / 1000 };
    if (flags & FLAG_SLIDE) note.slideFrom = SLIDE_SEMITONES;
    if (flags & FLAG_DEAD) note.dead = true;
    if (flags & FLAG_STACCATO) note.staccato = true;
    if (flags & FLAG_RIM) note.rim = true;
    if (flags & FLAG_SHAKE) note.stroke = "shake";
    if (flags & FLAG_BACK) note.stroke = "back";
    if (flags & FLAG_LEGATO) note.articulation = "legato";
    if (flags & FLAG_SHORT_RELEASE) note.articulation = "staccato";
    return note;
  });
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const isNumber = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);

function isStoredNote(value: unknown): value is StoredNote {
  return (
    Array.isArray(value) &&
    value.length === 5 &&
    value.every(isNumber) &&
    value[0] >= 0 &&
    Number.isInteger(value[1]) &&
    value[1] >= 0 &&
    value[1] <= 127 &&
    value[2] >= 1 &&
    value[2] <= 127 &&
    value[3] >= 0 &&
    Number.isInteger(value[4]) &&
    value[4] >= 0 &&
    value[4] <= MAX_FLAGS
  );
}

function parseList(value: unknown): StoredNote[] | null {
  if (!Array.isArray(value) || value.length > MAX_STORED_NOTES) return null;
  return value.every(isStoredNote) ? value : null;
}

/** Reads saved notes. A missing, damaged or oversized entry gives none. */
export function parseBandNotes(value: unknown): BandNotes | null {
  if (!isRecord(value) || !isNumber(value.engine) || !isNumber(value.seed)) return null;
  const drums = parseList(value.drums);
  const bass = parseList(value.bass);
  const keys = parseList(value.keys);
  const synth = parseList(value.synth);
  if (!drums || !bass) return null;
  const learnedDrums = Array.isArray(value.learnedDrums)
    ? value.learnedDrums.filter((item): item is LearnedDrumsReport => isRecord(item) && isNumber(item.start) && item.start >= 0 &&
        isNumber(item.confidence) && item.confidence >= 0 && item.confidence <= 1 && typeof item.learned === "boolean" &&
        (item.hats === undefined || item.hats === "steady" || item.hats === "beats"))
    : [];
  const detectedStops = Array.isArray(value.detectedStops) ? value.detectedStops.slice(0, MAX_STORED_NOTES).filter((time): time is number => isNumber(time) && time >= 0) : [];
  const sources = parsePartSources(value.sources);
  return { engine: value.engine, seed: value.seed, drums, bass, ...(keys?.length ? { keys } : {}), ...(synth?.length ? { synth } : {}), ...(learnedDrums.length ? { learnedDrums } : {}),
    ...(detectedStops.length ? { detectedStops } : {}), ...(sources ? { sources } : {}) };
}

/** The entry to save for a Generate's notes. */
export function bandNotesOf(notes: { drums: readonly NoteEvent[]; bass: readonly NoteEvent[]; keys?: readonly NoteEvent[]; synth?: readonly NoteEvent[] }, engine: number, seed: number): BandNotes {
  return { engine, seed, drums: toStoredNotes(notes.drums), bass: toStoredNotes(notes.bass), ...(notes.keys?.length ? { keys: toStoredNotes(notes.keys) } : {}), ...(notes.synth?.length ? { synth: toStoredNotes(notes.synth) } : {}) };
}

/**
 * The entry after a Generate. A part that was generated has its new notes; a part that was not (Back to generated renders one part alone)
 * keeps what was saved for it, and a part turned off has none.
 */
export function updatedBandNotes(
  previous: BandNotes | null,
  made: { drums: readonly NoteEvent[]; bass: readonly NoteEvent[]; keys?: readonly NoteEvent[]; synth?: readonly NoteEvent[] },
  generated: PartToggles,
  parts: PartToggles,
  engine: number,
  seed: number,
  learnedDrums?: LearnedDrumsReport[],
  detectedStops?: number[],
  sources?: PartSources,
): BandNotes {
  const part = (kind: BandPart): StoredNote[] => (generated[kind] ? toStoredNotes(made[kind] ?? []) : parts[kind] ? (previous?.[kind] ?? []) : []);
  const keys = part("keys");
  const synth = part("synth");
  const report = generated.drums ? learnedDrums : parts.drums ? previous?.learnedDrums : undefined;
  const stops = generated.drums || generated.bass ? detectedStops : previous?.detectedStops;
  // A part generated now says where its bars came from; one kept from before keeps what it said.
  const source = (kind: "drums" | "bass") => (generated[kind] ? sources?.[kind] : parts[kind] ? previous?.sources?.[kind] : undefined);
  const drumSources = source("drums");
  const bassSources = source("bass");
  const madeFrom = drumSources?.length || bassSources?.length ? { ...(drumSources?.length ? { drums: drumSources } : {}), ...(bassSources?.length ? { bass: bassSources } : {}) } : undefined;
  return { engine, seed, drums: part("drums"), bass: part("bass"), ...(keys.length ? { keys } : {}), ...(synth.length ? { synth } : {}), ...(report?.length ? { learnedDrums: report } : {}),
    ...(stops?.length ? { detectedStops: stops } : {}), ...(madeFrom ? { sources: madeFrom } : {}) };
}
