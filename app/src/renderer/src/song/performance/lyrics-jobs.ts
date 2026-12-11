import { create } from "zustand";
import type { PcmAudio } from "../types";
import { pastedLines } from "./lyrics-align";
import { LyricsCancelled, transcribeLyrics } from "./lyrics-run";
import { noSingingMessage } from "./lyrics-passes";
import { lyricsMadeRecord, lyricTimings, saveLyricsChart } from "./lyrics-chart";
import { flushSettings } from "./settings";
import { type LyricsOptions } from "./lyrics-options";
import { lyricsOptions } from "./lyrics-song-options";

export interface LyricsJob {
  busy: boolean;
  status: string;
  error: string;
  text?: string;
}
export const useLyricsJobs = create<{ jobs: Record<string, LyricsJob> }>(() => ({ jobs: {} }));
interface Running {
  keys: Set<string>;
  abort: AbortController;
}
const running = new Map<string, Running>();
function update(task: Running, patch: Partial<LyricsJob>) {
  useLyricsJobs.setState((state) => ({ jobs: { ...state.jobs, ...Object.fromEntries([...task.keys].map((key) => [key, { ...state.jobs[key], ...patch }])) } }));
}
export function migrateLyricsJob(from: string, to: string) {
  const task = running.get(from);
  if (!task) return;
  task.keys.add(to);
  running.set(to, task);
  update(task, useLyricsJobs.getState().jobs[from]);
}
export function cancelLyrics(key: string) {
  const task = running.get(key);
  if (!task) return;
  task.abort.abort();
  update(task, { busy: false, status: "Transcription cancelled. Generate lyrics to retry." });
  for (const alias of task.keys) running.delete(alias);
}
/**
 * Jobs belong to the song, not a mounted tab. No pedal or MIDI access.
 * With `pasted` lyrics, the transcriber only times them: the chart keeps the pasted words and gets the heard timings.
 */
export async function generateLyrics(key: string, audio: PcmAudio, options: LyricsOptions = lyricsOptions(key), pasted?: string): Promise<void> {
  if (running.has(key)) return;
  const lines = pasted === undefined ? undefined : pastedLines(pasted);
  if (lines && !lines.some(Boolean)) {
    useLyricsJobs.setState((state) => ({ jobs: { ...state.jobs, [key]: { busy: false, status: "", error: "Paste some lyrics to time first." } } }));
    return;
  }
  const task: Running = { keys: new Set([key]), abort: new AbortController() };
  running.set(key, task);
  update(task, { busy: true, status: "Preparing vocals…", error: "" });
  const finish = () => {
    for (const alias of task.keys) running.delete(alias);
    update(task, { busy: false });
  };
  try {
    const result = await transcribeLyrics({
      audio,
      options,
      pasted: lines,
      signal: task.abort.signal,
      onStatus: (status) => update(task, { status }),
    });
    if (!result.text) {
      update(task, {
        status: lines
          ? "No words to time in the vocals. Check the pasted lyrics."
          : result.diagnostic
            ? noSingingMessage(result.diagnostic)
            : "No singing found in the vocals. Import or type lyrics, or retry transcription.",
      });
      finish();
      return;
    }
    if (task.abort.signal.aborted) return;
    const status = lines ? timedStatus(result) : "Lyrics ready. Review the words and timing while listening.";
    update(task, { text: result.text, status });
    try {
      const made = lyricsMadeRecord(options, new Date().toISOString());
      const timings = result.lines ? lyricTimings(result.text, result.lines) : undefined;
      for (const alias of task.keys) saveLyricsChart(alias, { text: result.text, source: lines ? "aligned" : "transcribed", made, timings });
      await flushSettings();
    } catch (e) {
      update(task, { error: `${lines ? "Lyrics timed" : "Lyrics generated"}, but saving failed: ${String(e)}. Export a copy.` });
    }
    finish();
  } catch (e) {
    // A cancelled run was already reported by cancelLyrics.
    if (!(e instanceof LyricsCancelled)) {
      update(task, { error: String(e), status: "" });
      finish();
    }
  }
}

/** The most extra passages the status names; the rest are counted. */
const EXTRA_NAMED = 3;

/** m:ss for a time in seconds. */
function clock(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}

/** A few words of a passage, shortened to fit in a sentence. */
function quote(words: string): string {
  if (words.length <= 40) return `“${words}”`;
  const cut = words.slice(0, 40);
  const space = cut.lastIndexOf(" ");
  return `“${(space > 20 ? cut.slice(0, space) : cut).trimEnd()}…”`;
}

/**
 * What timing pasted lyrics did: how many lines the aligner placed by their sound, how many sit between their neighbours, which the
 * recording seems to leave out, and where it sings words that are not in the lyrics.
 */
export function timedStatus(result: {
  placed: number;
  aligned?: number;
  notSung?: number;
  extra?: readonly { start: number; words: string; repeats?: string }[];
  alignerError?: string;
}): string {
  const plural = (count: number) => `${count} line${count === 1 ? "" : "s"}`;
  const aligned = result.aligned ? ` ${plural(result.aligned)} placed by their sound.` : "";
  const placed = result.placed ? ` ${plural(result.placed)} with no heard words sit between their neighbours; check those.` : "";
  const notSung = result.notSung
    ? ` ${plural(result.notSung)} ${result.notSung === 1 ? "seems" : "seem"} not to be sung in this recording; ${result.notSung === 1 ? "it stays" : "they stay"} in your lyrics, marked “not sung”.`
    : "";
  const extra = result.extra?.length
    ? ` The recording also sings words that are not in your lyrics: ${result.extra
        .slice(0, EXTRA_NAMED)
        .map((passage) => `${clock(passage.start)} (${passage.repeats ? `${quote(passage.repeats)} again` : quote(passage.words)})`)
        .join(", ")}${result.extra.length > EXTRA_NAMED ? ` and ${result.extra.length - EXTRA_NAMED} more` : ""}. They were not added.`
    : "";
  const failed = result.alignerError ? ` The aligner did not run (${result.alignerError}), so the times come from the transcript.` : "";
  return `Lyrics timed to the vocals.${aligned}${placed}${notSung}${extra}${failed}`;
}
