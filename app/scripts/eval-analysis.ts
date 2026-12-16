// The analysis scoreboard (spec 180). It compares what the app saved for each set song (key, tempo, beat grid, chords, sections and the
// lyrics chart) with a truth file per song, and prints one table. It reads the library index only, never the audio, so it runs on the
// Mac against the installed app's library without copying anything.
//
//   npm run eval:analysis -- --truth <dir> [--library <song-library folder>] [--results <csv>] [--drafts]
//   npm run eval:analysis -- --seed <songmaps dir> --truth <dir>      writes draft truth files from the song maps
//   npm run eval:analysis -- --stamp-takes [--truth <dir>] [--library <folder>]   records the library's take in truth files that name none
//   npm run eval:analysis -- --queue [--reveal] [--truth <dir>] [--library <folder>]   short excerpts to review by ear (spec 237)
//
// Only fields marked `"confirmedBy": "Eduard"` are scored, unless --drafts is given. A truth file that names its take is scored only
// against that take: another recording of the song reads "Different take" and scores nothing.

import { existsSync, readFileSync, readdirSync, writeFileSync, appendFileSync, mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { basename, join } from "node:path";
import { execSync } from "node:child_process";
import { parseSongMap } from "@/song/songmap/songmap";
import { parseChordName } from "@/song/band/harmony";
import {
  KEY_WEIGHTS,
  beatF,
  boundaryF,
  chordAccuracy,
  keyRelation,
  lyricLineError,
  parseKeyName,
  tempoRelation,
  type TimedChord,
  type TimedLine,
} from "./eval-metrics";
import { compareTake, listeningQueue, parseReviews, parseTake, reveal, tallyLine, tallyReviews, takeOf, type Review, type Take } from "./eval-review";

/** One truth value and who confirmed it. */
interface Field<T> {
  value: T;
  confirmedBy: "Eduard" | "draft";
}

export interface Truth {
  /** The song's title in the library. */
  title: string;
  /** The song's length in seconds; the last chord runs to it. */
  duration?: number;
  key?: Field<string>;
  tempo?: Field<number>;
  beats?: Field<{ times: number[]; beatsPerBar: number; downbeat: number }>;
  sections?: Field<{ start: number; name: string }[]>;
  chords?: Field<TimedChord[]>;
  /** Lines of the official lyrics, timed to the take in the library. `sung: false` marks a line the take leaves out; it is not scored. */
  lyrics?: Field<(TimedLine & { sung?: false })[]>;
  /** The exact recording the truth was checked against (spec 237). */
  take?: Take;
  /** Listening reviews of short excerpts, kept apart from `confirmedBy` (spec 237). */
  reviews?: Review[];
}

const TRUTH_FIELDS = new Set(["title", "duration", "key", "tempo", "beats", "sections", "chords", "lyrics", "take", "reviews"]);

/** Reads and checks a truth file. Throws with the file's name and the problem. */
export function parseTruth(text: string, file: string): Truth {
  const data = JSON.parse(text) as Record<string, unknown>;
  const unknown = Object.keys(data).filter((field) => !TRUTH_FIELDS.has(field));
  if (unknown.length) throw new Error(`${file}: unknown field ${unknown.join(", ")}`);
  if (typeof data.title !== "string" || !data.title) throw new Error(`${file}: the title is missing`);
  for (const field of ["key", "tempo", "beats", "sections", "chords", "lyrics"]) {
    const entry = data[field] as Field<unknown> | undefined;
    if (entry === undefined) continue;
    if (typeof entry !== "object" || entry === null || !("value" in entry)) throw new Error(`${file}: ${field} has no value`);
    if (entry.confirmedBy !== "Eduard" && entry.confirmedBy !== "draft") throw new Error(`${file}: ${field} must be confirmed by "Eduard" or "draft"`);
  }
  if (data.key && !parseKeyName((data.key as Field<string>).value)) throw new Error(`${file}: the key is not like "F# minor"`);
  if (data.take !== undefined) parseTake(data.take, file);
  if (data.reviews !== undefined) parseReviews(data.reviews, file);
  return data as unknown as Truth;
}

/** What the app saved for one song, read from its library settings. */
export interface Reading {
  key?: string;
  tempo?: number;
  beats?: number[];
  downbeats?: number[];
  sections?: number[];
  chords?: TimedChord[];
  lyrics?: TimedLine[];
  analysisVersion?: number;
}

const LRC_LINE = /^\[(\d+):(\d+(?:\.\d+)?)\]\s*(.*)$/;

/** The sung lines of a lyrics chart: timed lines with words, without chord tokens, cues, headings or section lines. */
export function chartLines(chart: string): TimedLine[] {
  const lines: TimedLine[] = [];
  for (const raw of chart.split(/\r?\n/)) {
    const match = LRC_LINE.exec(raw.trim());
    if (!match) continue;
    const text = match[3]
      .replace(/\{[^}]*\}/g, "")
      .replace(/\[[^\]]*\]/g, "")
      .trim();
    if (!text || text.startsWith("#") || /^[.\s|]*$/.test(text)) continue;
    lines.push({ time: Number(match[1]) * 60 + Number(match[2]), text });
  }
  return lines;
}

/**
 * The chords of a chart's chord lines, such as `[0:12.16] [C#m] [F#5] . [C#m]`. Each chord or `.` (the chord before, held) takes an equal
 * share of the time to the next chord line, so a line is read as bars. Lyric lines between chord lines do not cut it short. The last line
 * runs to `end`.
 */
export function chartChords(chart: string, end: number): TimedChord[] {
  const lines: { time: number; slots: string[] }[] = [];
  for (const raw of chart.split(/\r?\n/)) {
    const match = LRC_LINE.exec(raw.trim());
    if (!match) continue;
    const tokens = match[3].replace(/\{[^}]*\}/g, "").trim().split(/\s+/).filter((token) => token && token !== "|");
    const chords = tokens.every((token) => token === "." || (/^\[[^\]]+\]$/.test(token) && (token === "[N]" || parseChordName(token.slice(1, -1)))));
    if (!tokens.length || !chords || tokens.every((token) => token === ".")) continue;
    lines.push({ time: Number(match[1]) * 60 + Number(match[2]), slots: tokens.map((token) => (token === "." ? "." : token.slice(1, -1))) });
  }
  const chords: TimedChord[] = [];
  lines.forEach((line, index) => {
    const until = index + 1 < lines.length ? lines[index + 1].time : Math.max(end, line.time + line.slots.length);
    const slot = (until - line.time) / line.slots.length;
    line.slots.forEach((name, k) => {
      if (name === ".") return;
      chords.push({ time: Math.round((line.time + slot * k) * 1000) / 1000, name });
    });
  });
  return chords;
}

/** Reads the analysis and the charts a song keeps in its library settings. */
export function readingOf(settings: Record<string, string>): Reading {
  let options: Record<string, unknown> = {};
  try {
    options = JSON.parse(settings[":options"] || "{}") as Record<string, unknown>;
  } catch {
    /* an unreadable options entry scores as missing */
  }
  const analysis = (options.analysis ?? {}) as {
    version?: number;
    key?: { estimate?: { name?: string } };
    tempo?: { bpm?: number };
    sections?: { start: number }[];
    chords?: { chords?: TimedChord[] };
  };
  const grid = options.beatGrid as { beats?: number[]; beatsPerBar?: number; downbeat?: number } | undefined;
  const reading: Reading = { analysisVersion: analysis.version };
  reading.key = analysis.key?.estimate?.name ?? (options.detectedKey as { name?: string } | undefined)?.name;
  const bpm = Number(settings[":bpm"]);
  reading.tempo = analysis.tempo?.bpm ?? (Number.isFinite(bpm) && bpm > 0 ? bpm : undefined);
  if (grid?.beats?.length && grid.beatsPerBar) {
    reading.beats = grid.beats;
    reading.downbeats = grid.beats.filter((_, i) => i >= (grid.downbeat ?? 0) && (i - (grid.downbeat ?? 0)) % grid.beatsPerBar! === 0);
  }
  if (analysis.sections) reading.sections = analysis.sections.map((section) => section.start);
  if (analysis.chords?.chords) reading.chords = analysis.chords.chords;
  if (settings[":lyrics"]) reading.lyrics = chartLines(settings[":lyrics"]);
  return reading;
}

/** One song's scores. A missing score is a field the truth does not confirm or the app did not save. */
export interface Score {
  title: string;
  /** "same", "not recorded", or "Different take" (nothing else is scored then) */
  take?: string;
  /** Finished listening reviews, per field */
  reviews?: string;
  key?: string;
  keyScore?: number;
  tempo?: string;
  beatF?: number;
  downbeatF?: number;
  chordRoot?: number | null;
  chordMajmin?: number | null;
  chordSevenths?: number | null;
  sectionF05?: number;
  sectionF3?: number;
  lyricMs?: number | null;
}

/** Scores one song. `drafts` also scores fields not yet confirmed. With `take`, a truth checked against another recording scores nothing. */
export function scoreSong(truth: Truth, reading: Reading, drafts: boolean, take?: Take): Score {
  const use = <T>(field: Field<T> | undefined): T | undefined => (field && (drafts || field.confirmedBy === "Eduard") ? field.value : undefined);
  const score: Score = { title: truth.title };
  if (take) {
    const match = compareTake(truth.take, take);
    if (match === "different") return { title: truth.title, take: "Different take" };
    score.take = match;
  }
  if (truth.reviews) score.reviews = tallyLine(tallyReviews(truth.reviews));
  const key = use(truth.key);
  if (key && reading.key) {
    const estimate = parseKeyName(reading.key);
    const relation = estimate ? keyRelation(parseKeyName(key)!, estimate) : "wrong";
    score.key = `${relation} (${reading.key})`;
    score.keyScore = KEY_WEIGHTS[relation];
  }
  const tempo = use(truth.tempo);
  if (tempo && reading.tempo) score.tempo = `${tempoRelation(tempo, reading.tempo)} (${Math.round(reading.tempo * 10) / 10})`;
  const beats = use(truth.beats);
  if (beats && reading.beats && reading.downbeats) {
    score.beatF = beatF(beats.times, reading.beats);
    const downbeats = beats.times.filter((_, i) => i >= beats.downbeat && (i - beats.downbeat) % beats.beatsPerBar === 0);
    score.downbeatF = beatF(downbeats, reading.downbeats);
  }
  const chords = use(truth.chords);
  if (chords && reading.chords) {
    const end = truth.duration ?? Math.max(...chords.map((chord) => chord.time)) + 4;
    score.chordRoot = chordAccuracy(chords, reading.chords, end, "root");
    score.chordMajmin = chordAccuracy(chords, reading.chords, end, "majmin");
    score.chordSevenths = chordAccuracy(chords, reading.chords, end, "sevenths");
  }
  const sections = use(truth.sections);
  if (sections && reading.sections) {
    const starts = sections.map((section) => section.start);
    score.sectionF05 = boundaryF(starts, reading.sections, 0.5);
    score.sectionF3 = boundaryF(starts, reading.sections, 3);
  }
  const lyrics = use(truth.lyrics);
  if (lyrics && reading.lyrics) {
    const error = lyricLineError(
      lyrics.filter((line) => line.sung !== false),
      reading.lyrics,
    );
    score.lyricMs = error === null ? null : Math.round(error * 1000);
  }
  return score;
}

/** Draft truth from a song map: key, tempo, sections, the chart's chords and its lyric lines, all marked draft. */
export function truthFromSongMap(text: string): Truth | null {
  const { map } = parseSongMap(text);
  if (!map?.title) return null;
  const draft = <T>(value: T): Field<T> => ({ value, confirmedBy: "draft" });
  const truth: Truth = { title: map.title };
  if (map.duration) truth.duration = map.duration;
  if (map.key) truth.key = draft(map.key.name);
  if (map.bpm) truth.tempo = draft(map.bpm);
  if (map.sections.length) truth.sections = draft(map.sections.map((section) => ({ start: section.start, name: section.name })));
  if (map.chart) {
    const end = map.duration ?? map.sections.at(-1)?.end ?? 0;
    const chords = chartChords(map.chart, end);
    if (chords.length) truth.chords = draft(chords);
    const lines = chartLines(map.chart);
    if (lines.length) truth.lyrics = draft(lines);
  }
  return truth;
}

/** The library song a truth file names, by title. Throws when the library has none. */
export function findSong<S extends { title: string }>(songs: readonly S[], truth: Truth, file: string): S {
  const song = songs.find((entry) => entry.title.trim().toLowerCase() === truth.title.trim().toLowerCase());
  if (!song) throw new Error(`${file}: no song called "${truth.title}" in the library`);
  return song;
}

function arg(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

const percent = (value: number | null | undefined): string => (value === undefined ? "–" : value === null ? "n/a" : `${Math.round(value * 100)}%`);

/** The installed app's library folder on this computer. */
function defaultLibrary(): string {
  const support = process.platform === "darwin" ? join(homedir(), "Library", "Application Support") : join(homedir(), ".config");
  for (const name of ["VLTN Tone Studio", "vltn-tone-studio"]) {
    const path = join(support, name, "song-library");
    if (existsSync(join(path, "library.json"))) return path;
  }
  throw new Error("No song library found. Pass --library <song-library folder>.");
}

function seed(songmaps: string, truthDir: string): void {
  mkdirSync(truthDir, { recursive: true });
  for (const file of readdirSync(songmaps).filter((name) => name.endsWith(".songmap.md"))) {
    const truth = truthFromSongMap(readFileSync(join(songmaps, file), "utf8"));
    if (!truth) continue;
    const target = join(truthDir, basename(file, ".songmap.md") + ".json");
    if (existsSync(target)) {
      console.log(`kept ${target} (already there)`);
      continue;
    }
    writeFileSync(target, JSON.stringify(truth, null, 2) + "\n");
    console.log(`wrote ${target}`);
  }
}

type IndexSong = { title: string; duration: number; audio?: { sha256?: string; kind?: string }[]; settings: Record<string, string> };

/** Records the library's take in each truth file that names none. A file that names a take keeps it. */
function stampTakes(truthDir: string, songs: readonly IndexSong[]): void {
  for (const file of readdirSync(truthDir).filter((name) => name.endsWith(".json")).sort()) {
    const path = join(truthDir, file);
    const truth = parseTruth(readFileSync(path, "utf8"), file);
    if (truth.take) {
      console.log(`kept ${file} (names its take)`);
      continue;
    }
    truth.take = takeOf(findSong(songs, truth, file));
    writeFileSync(path, JSON.stringify(truth, null, 2) + "\n");
    console.log(`stamped ${file}: ${truth.take.duration} s${truth.take.sha256 ? `, ${truth.take.sha256.slice(0, 12)}…` : ", no digest in the library"}`);
  }
}

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${(seconds % 60).toFixed(1).padStart(4, "0")}`;

/** Prints excerpts to review by ear, blind unless `withAnswers`. */
function printQueue(truthDir: string, songs: readonly IndexSong[], withAnswers: boolean): void {
  for (const file of readdirSync(truthDir).filter((name) => name.endsWith(".json")).sort()) {
    const truth = parseTruth(readFileSync(join(truthDir, file), "utf8"), file);
    const song = findSong(songs, truth, file);
    const take = takeOf(song);
    if (compareTake(truth.take, take) === "different") {
      console.log(`${truth.title}: different take in the library, nothing to review`);
      continue;
    }
    const excerpts = listeningQueue(truth, truth.reviews ?? [], take);
    if (!excerpts.length) continue;
    console.log(`\n${truth.title}`);
    const reading = readingOf(song.settings);
    for (const excerpt of excerpts) {
      const answer = withAnswers ? `   app: ${reveal(excerpt, reading)}` : "";
      console.log(`  ${excerpt.field.padEnd(8)} ${clock(excerpt.from)}–${clock(excerpt.to)}  ${excerpt.ask}${answer}`);
    }
  }
  if (!withAnswers) console.log("\nWrite down what you hear first, then run again with --reveal to see what the app found.");
}

function run(): void {
  const truthDir = arg("truth") ?? join(homedir(), "AIProjects", "VLTNResources", "claude", "eval", "truth");
  const songmaps = arg("seed");
  if (songmaps) return seed(songmaps, truthDir);
  const drafts = process.argv.includes("--drafts");
  const library = arg("library") ?? defaultLibrary();
  const index = JSON.parse(readFileSync(join(library, "library.json"), "utf8")) as { songs: IndexSong[] };
  if (process.argv.includes("--stamp-takes")) return stampTakes(truthDir, index.songs);
  if (process.argv.includes("--queue")) return printQueue(truthDir, index.songs, process.argv.includes("--reveal"));
  const scores: Score[] = [];
  const versions = new Set<number>();
  for (const file of readdirSync(truthDir).filter((name) => name.endsWith(".json")).sort()) {
    const truth = parseTruth(readFileSync(join(truthDir, file), "utf8"), file);
    const song = findSong(index.songs, truth, file);
    const reading = readingOf(song.settings);
    if (reading.analysisVersion !== undefined) versions.add(reading.analysisVersion);
    scores.push(scoreSong(truth, reading, drafts, takeOf(song)));
  }
  const header = ["Song", "Take", "Key", "Tempo", "Beat F", "Downbeat F", "Chords root", "majmin", "sevenths", "Sections F 0.5s", "F 3s", "Lyric line error", "Reviews"];
  const rows = scores.map((s) => [
    s.title,
    s.take ?? "–",
    s.key ?? "–",
    s.tempo ?? "–",
    percent(s.beatF),
    percent(s.downbeatF),
    percent(s.chordRoot),
    percent(s.chordMajmin),
    percent(s.chordSevenths),
    percent(s.sectionF05),
    percent(s.sectionF3),
    s.lyricMs === undefined ? "–" : s.lyricMs === null ? "n/a" : `${s.lyricMs} ms`,
    s.reviews ?? "–",
  ]);
  const widths = header.map((title, column) => Math.max(title.length, ...rows.map((row) => row[column].length)));
  const line = (cells: string[]) => cells.map((cell, column) => cell.padEnd(widths[column])).join("  ");
  console.log(line(header));
  for (const row of rows) console.log(line(row));
  const keyScores = scores.filter((s) => s.keyScore !== undefined).map((s) => s.keyScore!);
  if (keyScores.length) console.log(`\nWeighted key score: ${(keyScores.reduce((a, b) => a + b, 0) / keyScores.length).toFixed(2)} over ${keyScores.length} songs`);
  if (drafts) console.log("Draft fields were scored too (--drafts).");

  const results = arg("results") ?? join(truthDir, "..", "results.csv");
  let commit = "unknown";
  try {
    commit = execSync("git rev-parse --short HEAD", { encoding: "utf8" }).trim();
  } catch {
    /* not in a checkout */
  }
  if (!existsSync(results)) {
    appendFileSync(results, "date,commit,analysisVersion,drafts,song,keyScore,tempo,beatF,downbeatF,chordRoot,chordMajmin,chordSevenths,sectionF05,sectionF3,lyricMs\n");
  }
  const date = new Date().toISOString().slice(0, 10);
  const csv = (value: unknown) => (value === undefined || value === null ? "" : `"${String(value).replaceAll('"', '""')}"`);
  for (const s of scores) {
    appendFileSync(
      results,
      [date, commit, [...versions].join("/"), drafts, s.title, s.keyScore, s.tempo, s.beatF, s.downbeatF, s.chordRoot, s.chordMajmin, s.chordSevenths, s.sectionF05, s.sectionF3, s.lyricMs]
        .map(csv)
        .join(",") + "\n",
    );
  }
  console.log(`\nAppended ${scores.length} rows to ${results}`);
}

// Run only as a script, not when a test imports the functions.
if (process.argv[1] && /eval-analysis/.test(process.argv[1])) {
  try {
    run();
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  }
}

