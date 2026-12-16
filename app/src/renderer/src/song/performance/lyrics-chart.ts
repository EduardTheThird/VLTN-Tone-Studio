// Where a song's lyrics chart came from, and what it replaced. The chart is the `:lyrics` text track. Its source and the model that
// made it live in the song's `:options`, so a bulk run can tell a chart it may replace from one the performer wrote.

import { readOptions, getSetting, setSetting } from "./settings";
import type { LyricsOptions } from "./lyrics-options";
import type { LineTiming } from "./lyrics-force-align";

/**
 * `transcribed`: made by the transcriber and not touched since. `aligned`: the performer's own words, timed by the transcriber.
 * `user`: typed, imported or edited by hand. `unknown`: a chart made before 0.9.2, when the source was not recorded. Tone Studio cannot tell
 * whether the performer typed it, so it is protected unless the performer says otherwise.
 */
export type ChartSource = "transcribed" | "aligned" | "user" | "unknown";

export interface LyricsMade {
  model: string;
  quality: string;
  language: string;
  at: string;
}

/** The chart a save replaced, kept once so the performer can restore it. */
export interface PreviousChart {
  text: string;
  source: ChartSource;
}

/** The recorded source of a chart. Anything other than a recorded source (including none) is `unknown`, never `user` by default. */
export function chartSourceOf(options: Record<string, unknown>): ChartSource {
  const source = options.chartSource;
  return source === "transcribed" || source === "aligned" || source === "user" ? source : "unknown";
}

export function lyricsMadeOf(options: Record<string, unknown>): LyricsMade | null {
  const made = options.lyricsMade as Partial<LyricsMade> | undefined;
  return made && typeof made.model === "string" && typeof made.quality === "string" && typeof made.language === "string" ? (made as LyricsMade) : null;
}

export function previousChartOf(options: Record<string, unknown>): PreviousChart | null {
  const previous = options.previousChart as Partial<PreviousChart> | undefined;
  return previous && typeof previous.text === "string" && previous.text.trim() ? { text: previous.text, source: chartSourceOf({ chartSource: previous.source }) } : null;
}

/**
 * Where each line of a timed chart got its time (spec 189), keyed by the line exactly as the chart writes it (`[mm:ss.xx] words`). An
 * edited line no longer matches its key, so it loses its mark: the performer has checked it.
 */
export type LyricTimings = Record<string, LineTiming>;

const TIMINGS = new Set<string>(["aligned", "heard", "estimated", "not-sung"]);

/** The line key: the LRC line without surrounding spaces. */
export const lyricLineKey = (line: string): string => line.trim();

export function lyricTimingsOf(options: Record<string, unknown>): LyricTimings {
  const value = options.lyricTimings;
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return Object.fromEntries(Object.entries(value).filter(([, timing]) => typeof timing === "string" && TIMINGS.has(timing))) as LyricTimings;
}

/** The timings of a chart's sung lines, from the lines a run timed. Breaks carry no words and get no mark. */
export function lyricTimings(chart: string, lines: readonly { text: string; timing: LineTiming }[]): LyricTimings {
  const keys = chart.split(/\r?\n/).map(lyricLineKey);
  const result: LyricTimings = {};
  lines.forEach((line, index) => {
    if (line.text && keys[index]) result[keys[index]] = line.timing;
  });
  return result;
}

/** The lines still worth a listen: placed between neighbours, timed from the transcript rather than by their sound, or seemingly not sung. */
export const lineNeedsCheck = (timing: LineTiming | undefined): boolean => timing === "estimated" || timing === "heard" || timing === "not-sung";

/** Removes one line's mark after the performer listened to it. The chart text is not touched. */
export function markLyricLineChecked(songKey: string, line: string): void {
  const options = readOptions<Record<string, unknown>>(songKey, {});
  const timings = lyricTimingsOf(options);
  const key = lyricLineKey(line);
  if (!(key in timings)) return;
  delete timings[key];
  setSetting(songKey, ":options", JSON.stringify({ ...options, lyricTimings: timings }));
}

/**
 * What the performer heard at one place in the chart (spec 240): `sung` when the line is sung there, `skipped` when this take leaves it out.
 * Keyed like the timings, by the line as the chart writes it with its time, so each occurrence of a repeated line has its own mark. The
 * chart text is never changed: a skipped line stays in the lyrics and only leaves the stage and audience views.
 */
export type LyricTake = "sung" | "skipped";
export type LyricTakes = Record<string, LyricTake>;

export function lyricTakesOf(options: Record<string, unknown>): LyricTakes {
  const value = options.lyricTakes;
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return Object.fromEntries(Object.entries(value).filter(([, take]) => take === "sung" || take === "skipped")) as LyricTakes;
}

/**
 * Records what the performer heard at one line, or clears it with null. Either answer means the line was listened to, so its timing mark
 * goes too. The chart text is not touched.
 */
export function setLyricTake(songKey: string, line: string, take: LyricTake | null): void {
  const options = readOptions<Record<string, unknown>>(songKey, {});
  const key = lyricLineKey(line);
  const takes = lyricTakesOf(options);
  const timings = lyricTimingsOf(options);
  if (take) takes[key] = take;
  else delete takes[key];
  delete timings[key];
  const next: Record<string, unknown> = { ...options, lyricTakes: takes, lyricTimings: timings };
  if (!Object.keys(takes).length) delete next.lyricTakes;
  setSetting(songKey, ":options", JSON.stringify(next));
}

/** The chart as the stage and audience show it: every line but the ones marked skipped on this take. Breaks and untimed text stay. */
export function takeLyrics(lrc: string, takes: LyricTakes): string {
  if (!Object.values(takes).includes("skipped")) return lrc;
  return lrc
    .split(/\r?\n/)
    .filter((line) => takes[lyricLineKey(line)] !== "skipped")
    .join("\n");
}

/**
 * The lyrics the stage shows: what the lyrics track last reported for this chart, or the whole chart when the chart has changed since,
 * so a stale report never hides a line of new lyrics.
 */
export function shownLyricsFor(lyrics: string, report: { from: string; shown: string } | null): string {
  return report && report.from === lyrics ? report.shown : lyrics;
}

/** The words of each sung line that the chart writes more than once, in lower case without punctuation: the lines whose place is worth a check. */
export function repeatedLyricWords(lines: readonly { text: string }[]): Set<string> {
  const counts = new Map<string, number>();
  for (const line of lines) {
    const words = repeatKey(line.text);
    if (words) counts.set(words, (counts.get(words) ?? 0) + 1);
  }
  return new Set([...counts].filter(([, count]) => count > 1).map(([words]) => words));
}

export const repeatKey = (text: string): string =>
  text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s']/gu, " ")
    .replace(/\s+/g, " ")
    .trim();

export function lyricsMadeRecord(options: LyricsOptions, at: string): LyricsMade {
  return { model: options.model, quality: options.quality, language: options.language, at };
}

/**
 * The lines of an LRC chart, in order, without their times. Blank lines (section breaks) stay, as empty strings, so the chart can be
 * timed again with the same breaks. Trailing breaks are dropped.
 */
export function lrcTexts(lrc: string): string[] {
  const lines = lrc.split(/\r?\n/).flatMap((line) => {
    const match = /^\[\d+:[0-5]\d(?:\.\d+)?\]\s?(.*)$/.exec(line.trim());
    return match ? [match[1].trim()] : [];
  });
  while (lines.length && lines[lines.length - 1] === "") lines.pop();
  return lines;
}

/**
 * The options of a song after a new chart is saved: the chart's source, the model that made it, and the chart it replaces, kept once. `previous`
 * is the chart being replaced, or null when there was none.
 */
export function withLyricsChart(
  options: Record<string, unknown>,
  previous: PreviousChart | null,
  chart: { source: ChartSource; made?: LyricsMade; timings?: LyricTimings },
): Record<string, unknown> {
  const next: Record<string, unknown> = { ...options, chartSource: chart.source };
  if (chart.made) next.lyricsMade = chart.made;
  // A new chart has new lines, so marks for the old ones go.
  if (chart.timings && Object.keys(chart.timings).length) next.lyricTimings = chart.timings;
  else delete next.lyricTimings;
  // What the performer heard on the old chart's lines says nothing about the new one.
  delete next.lyricTakes;
  if (previous && previous.text.trim()) next.previousChart = previous;
  return next;
}

/** Settings to write for a new chart: the text, and the options with its source, the model that made it, and the chart it replaces. */
export function lyricsSaveValues(
  options: Record<string, unknown>,
  previousText: string,
  chart: { text: string; source: ChartSource; made?: LyricsMade; timings?: LyricTimings },
): Record<string, string> {
  const replaced = previousText.trim() && previousText !== chart.text ? { text: previousText, source: chartSourceOf(options) } : null;
  return { ":lyrics": chart.text, ":options": JSON.stringify(withLyricsChart(options, replaced, chart)) };
}

/** Saves a new lyrics chart on a song, keeping the chart it replaces. */
export function saveLyricsChart(songKey: string, chart: { text: string; source: ChartSource; made?: LyricsMade; timings?: LyricTimings }): void {
  const values = lyricsSaveValues(readOptions<Record<string, unknown>>(songKey, {}), getSetting(songKey, ":lyrics"), chart);
  setSetting(songKey, ":lyrics", values[":lyrics"]);
  setSetting(songKey, ":options", values[":options"]);
}

/** Records that the performer edited the chart. Any chart but a `user` one becomes `user`; the chart it replaced is not touched. */
export function markLyricsEdited(songKey: string): void {
  const options = readOptions<Record<string, unknown>>(songKey, {});
  if (chartSourceOf(options) === "user") return;
  setSetting(songKey, ":options", JSON.stringify({ ...options, chartSource: "user" }));
}

/** Puts the chart that the last save replaced back, once. Returns false when there is none to restore. */
export function restoreLyricsChart(songKey: string): boolean {
  const options = readOptions<Record<string, unknown>>(songKey, {});
  const previous = previousChartOf(options);
  if (!previous) return false;
  const next: Record<string, unknown> = { ...options, chartSource: previous.source };
  delete next.previousChart;
  delete next.lyricsMade;
  delete next.lyricTimings;
  delete next.lyricTakes;
  setSetting(songKey, ":lyrics", previous.text);
  setSetting(songKey, ":options", JSON.stringify(next));
  return true;
}
