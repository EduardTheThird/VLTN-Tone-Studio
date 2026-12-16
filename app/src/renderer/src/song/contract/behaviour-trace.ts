import { trackKey, validatePlaylists, type LibraryAudio, type LibrarySong, type Playlist } from "@shared/song-library";
import { isEntryOverride } from "@shared/entry-overrides";
import { cuesForDrums, resolveDrums } from "../band/drum-source";
import { defaultPartChoices, partKeysOf, pedalFallbackOf, readPartChoices } from "../band/part-choice";
import { BUS_NAMES, type BusName } from "../audio/outputs";
import { expandSectionCues, parseChart, timedCues, type Cue } from "../performance/chart";
import { computeChaseState, settledAt } from "../performance/midi-chase";
import { emergencyFileNames, routeTracks } from "../performance/emergency-tracks";
import { hasSavedPedalRhythm } from "../performance/rhythm-runtime";
import { emergencyStrip, setSheet } from "../performance/set-sheet";
import { BankTracker } from "../performance/bindings";
import { songEntries, songForEvent } from "../performance/song-triggers";
import { trackInfoOf } from "../tracks";

// The behaviour contract (spec 226): a small corpus of original synthetic shows and the trace of what the app decides for each, so a
// merge that keeps every file but changes what gets played or sent is caught. The trace is built only from the pure functions the
// player, the session and the exports use. It is compared with a committed copy; a planned change is listed in exceptions.json for one
// capability until a named version. Nothing here reaches another repository at run time.

/** The corpus format this reader understands. A show written for a newer reader opens as a preview only and is not compared. */
export const CONTRACT_FORMAT = 1;

/** The parts of the trace an exception can cover. */
export const CAPABILITIES = ["cues", "routing", "drums", "triggers", "resume", "exports"] as const;
export type Capability = (typeof CAPABILITIES)[number];

export interface ShowTrack {
  name: string;
  kind?: LibraryAudio["kind"];
  bus?: BusName;
  file?: string;
}

export interface ShowSong {
  id: string;
  title: string;
  duration: number;
  key?: string;
  tracks: ShowTrack[];
  chart?: string;
  /** The song's `:options`, as an object */
  options?: Record<string, unknown>;
  /** Sections for `{midi@section …}` cues, in song order */
  sections?: { name: string; start: number }[];
  /** Song positions to resume at, in seconds; the trace lists what is replayed there */
  resumeAt?: number[];
}

export interface Show {
  format: number;
  name: string;
  /** Where each expectation comes from: a documented rule or an observation, never another implementation */
  source: string;
  songs: ShowSong[];
  playlist: Omit<Playlist, "id"> & { id?: string };
  /** Incoming MIDI messages, for the song triggers */
  events?: { status: number; channel?: number; data1?: number; data2?: number }[];
}

export type ReadShow = { kind: "show"; show: Show } | { kind: "preview"; format: number; name: string };

/** Reads a corpus file. A newer format opens as a preview only; a malformed one throws with a sentence. */
export function readShow(value: unknown): ReadShow {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("A show must be an object.");
  const raw = value as Partial<Show>;
  if (!Number.isInteger(raw.format) || (raw.format as number) < 1) throw new Error("A show needs a format number.");
  const name = typeof raw.name === "string" ? raw.name : "";
  if ((raw.format as number) > CONTRACT_FORMAT) return { kind: "preview", format: raw.format as number, name };
  if (!name || typeof raw.source !== "string" || !Array.isArray(raw.songs) || !raw.playlist || !Array.isArray(raw.playlist.songs))
    throw new Error(`The show "${name || "unnamed"}" is missing its name, source, songs or playlist.`);
  for (const song of raw.songs) {
    if (typeof song?.id !== "string" || typeof song.title !== "string" || !Array.isArray(song.tracks))
      throw new Error(`A song of "${name}" is missing its id, title or tracks.`);
    for (const track of song.tracks) if (track.bus !== undefined && !(BUS_NAMES as readonly string[]).includes(track.bus)) throw new Error(`"${song.title}" has an unknown bus.`);
  }
  if (raw.playlist.overrides?.some((entry) => entry !== null && !isEntryOverride(entry))) throw new Error(`"${name}" has a malformed entry override.`);
  return { kind: "show", show: raw as Show };
}

/** The show's songs and playlist as the library holds them. The playlist is checked by the library's own guard. */
export function libraryOf(show: Show): { songs: LibrarySong[]; playlist: Playlist } {
  const songs = show.songs.map(
    (song): LibrarySong => ({
      id: song.id,
      title: song.title,
      artist: "",
      sourceName: "",
      duration: song.duration,
      ...(song.key ? { key: song.key } : {}),
      audio: song.tracks.map((track) => ({ sampleRate: 44100, frames: 0, channels: 2, ...track })),
      settings: { ...(song.chart !== undefined ? { "": song.chart } : {}), ...(song.options ? { ":options": JSON.stringify(song.options) } : {}) },
      updated: "",
    }),
  );
  const playlist: Playlist = { id: show.playlist.id ?? "00000000-0000-4000-8000-000000000226", ...show.playlist };
  validatePlaylists([playlist], songs);
  return { songs, playlist };
}

const hex = (bytes: readonly number[]) => bytes.map((byte) => byte.toString(16).toUpperCase().padStart(2, "0")).join(" ");
const round = (n: number) => Math.round(n * 1000) / 1000;

/** The cues in a stable order: by time, then by the order they were written. */
function orderedCues(cues: readonly Cue[]): Cue[] {
  return cues.map((cue, index) => ({ cue, index })).sort((a, b) => a.cue.time - b.cue.time || a.index - b.index).map(({ cue }) => cue);
}

function cueTrace(cues: readonly Cue[], sections: ShowSong["sections"]) {
  const expanded = expandSectionCues([...cues], sections ?? []);
  const timed = orderedCues(timedCues(expanded)).map((cue) => [round(cue.time), cue.messages.map(hex)]);
  const triggers: Record<string, string[][]> = {};
  for (const cue of cues) if (cue.trigger && cue.trigger !== "section") (triggers[cue.trigger] ??= []).push(cue.messages.map(hex));
  return { timed, triggers };
}

function routingTrace(song: LibrarySong, options: Record<string, unknown>) {
  const saved = options.trackBuses && typeof options.trackBuses === "object" ? (options.trackBuses as Record<string, unknown>) : {};
  const routes = song.audio
    .filter((track) => (track.kind ?? "stem") !== "source" || song.audio.length === 1)
    .map((track) => {
      const key = trackKey(track);
      const bus = (BUS_NAMES as readonly unknown[]).includes(saved[key]) ? (saved[key] as BusName) : (track.bus ?? "main");
      return { key, name: track.name, bus };
    });
  const { kept, left } = routeTracks(routes);
  return { audible: kept, silent: left.map((track) => [track.key, track.reason]) };
}

function drumsTrace(song: LibrarySong, options: Record<string, unknown>, cues: Cue[]) {
  const tracks = Object.fromEntries(song.audio.filter((track) => track.kind === "user").map((track) => [trackKey(track), trackInfoOf(track)]));
  const stems = Object.fromEntries(song.audio.filter((track) => (track.kind ?? "stem") === "stem").map((track) => [trackKey(track), true]));
  const parts = partKeysOf(tracks, stems);
  if (!parts.drums) return null;
  const choices = readPartChoices(options.partChoice, defaultPartChoices(null, parts));
  const decide = (armed: boolean) => {
    const source = resolveDrums({
      choice: choices.drums,
      fallback: pedalFallbackOf(choices, parts.drums?.generated !== undefined),
      hasRhythmCues: hasSavedPedalRhythm(song.settings),
      armed,
    });
    return { plays: source.plays, reason: source.reason, cuesSent: cuesForDrums(cues, choices.drums, source).length };
  };
  return { choice: choices.drums, armed: decide(true), notArmed: decide(false) };
}

function resumeTrace(cues: Cue[], positions: readonly number[] | undefined) {
  return (positions ?? []).map((at) => [at, computeChaseState(cues, at, new Set(), settledAt(cues, at)).map((message) => hex(message.bytes))]);
}

/**
 * The trace of one show, by capability. Every list is in a defined order and every number is rounded, so the same decisions always give
 * the same text, whatever order an object's keys were written in.
 */
export function behaviourTrace(show: Show): Record<Capability, unknown> {
  const { songs, playlist } = libraryOf(show);
  const cues: Record<string, unknown> = {};
  const routing: Record<string, unknown> = {};
  const drums: Record<string, unknown> = {};
  const resume: Record<string, unknown> = {};
  for (const [index, song] of songs.entries()) {
    const spec = show.songs[index];
    const options = spec.options ?? {};
    const parsed = parseChart(song.settings[""] ?? "");
    cues[song.id] = cueTrace(parsed, spec.sections);
    routing[song.id] = routingTrace(song, options);
    drums[song.id] = drumsTrace(song, options, parsed);
    resume[song.id] = resumeTrace(expandSectionCues(parsed, spec.sections ?? []), spec.resumeAt);
  }
  const entries = songEntries(songs);
  const bank = new BankTracker();
  const triggers = (show.events ?? []).map((event) => {
    bank.observe(event);
    return songForEvent(entries, event, bank)?.id ?? null;
  });
  const sheet = setSheet(playlist, songs);
  return {
    cues,
    routing,
    drums,
    triggers,
    resume,
    exports: {
      csvHeader: sheet.csv.split(/\r?\n/)[0],
      strip: emergencyStrip(playlist, songs).split("\n").slice(2).filter(Boolean),
      emergencyFiles: emergencyFileNames(playlist.songs.map((id) => songs.find((song) => song.id === id)?.title ?? "")),
    },
  };
}

/** JSON with every object's keys sorted, so the text depends only on the values. */
export function canonicalJson(value: unknown): string {
  const sort = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(sort);
    if (v && typeof v === "object") return Object.fromEntries(Object.keys(v).sort().map((key) => [key, sort((v as Record<string, unknown>)[key])]));
    return v;
  };
  return `${JSON.stringify(sort(value), null, 2)}\n`;
}

export interface ContractException {
  show: string;
  capability: Capability;
  /** Why the change is intended, in a sentence */
  reason: string;
  /** The version from which the exception no longer applies; by then the expected trace must be updated */
  until: string;
}

const versionParts = (version: string) => version.split(".").map((part) => Number.parseInt(part, 10) || 0);

/** Whether `version` is at or past `until`, comparing dotted numbers. */
export function reached(version: string, until: string): boolean {
  const a = versionParts(version);
  const b = versionParts(until);
  for (let i = 0; i < Math.max(a.length, b.length); i++) if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) > (b[i] ?? 0);
  return true;
}

/** Checks the exception list: known capabilities, a reason and a version each, and none expired at `version`. */
export function checkExceptions(list: unknown, version: string): ContractException[] {
  if (!Array.isArray(list)) throw new Error("exceptions.json must be a list.");
  return list.map((item) => {
    const entry = item as Partial<ContractException>;
    if (typeof entry.show !== "string" || !(CAPABILITIES as readonly unknown[]).includes(entry.capability) || !entry.reason || typeof entry.until !== "string")
      throw new Error("Each exception needs a show, a capability, a reason and an until version.");
    if (reached(version, entry.until)) throw new Error(`The exception for ${entry.show} ${entry.capability} expired at ${entry.until}. Update the expected trace.`);
    return entry as ContractException;
  });
}

/** The capabilities whose traces differ, leaving out those an exception covers. */
export function changedCapabilities(expected: Record<string, unknown>, actual: Record<string, unknown>, show: string, exceptions: readonly ContractException[]): Capability[] {
  return CAPABILITIES.filter(
    (capability) => canonicalJson(expected[capability]) !== canonicalJson(actual[capability]) && !exceptions.some((e) => e.show === show && e.capability === capability),
  );
}
