import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import type { PcmAudio } from "@/song/types";
import { cancelLyrics, generateLyrics, useLyricsJobs } from "@/song/performance/lyrics-jobs";
import {
  chartSourceOf,
  lineNeedsCheck,
  lrcTexts,
  lyricLineKey,
  lyricTimingsOf,
  markLyricLineChecked,
  markLyricsEdited,
  previousChartOf,
  repeatedLyricWords,
  repeatKey,
  restoreLyricsChart,
  setLyricTake,
  takeLyrics,
  lyricTakesOf,
  type LyricTake,
} from "@/song/performance/lyrics-chart";
import { hasSignal } from "@/song/performance/sources";
import { loadLyricsChoice, LYRIC_LANGUAGES, saveLyricsChoice, type LyricsChoice, type LyricsLanguage } from "@/song/performance/lyrics-options";
import { lyricsOptions } from "@/song/performance/lyrics-song-options";
import { getSetting, readOptions, setSetting } from "@/song/performance/settings";
import { host } from "@/host";
import { useActiveIndex } from "@/song/performance/playback-clock";
import { LyricsModelPicker } from "./LyricsModelPicker";
import { findLyricsModel } from "@/song/performance/lyrics-models";
import { HelpNote } from "@/components/ui/help-note";

/** What the chart's source means to the performer, shown under its title. */
const SOURCE_NOTE = {
  transcribed: "Made by the transcriber from the vocals. Edit it and it becomes yours.",
  aligned: "Your words, timed by the transcriber. Edit it and it becomes yours.",
  user: "Yours: typed, imported or edited by hand. Only you change it.",
  unknown: "Made before version 0.9.2, when Tone Studio did not record where it came from. Kept unless you replace it.",
} as const;

/** The mark a timed line shows (spec 189). A line placed by its sound needs no mark. */
const TIMING_MARK = {
  heard: { label: "transcript", title: "Timed from the transcript's words, not placed by its sound. Listen to check it." },
  estimated: { label: "check", title: "No words were heard here, so the line sits between its neighbours. Listen and fix its time." },
  "not-sung": {
    label: "not sung",
    title: "Nothing was heard between the lines around it, so this recording seems to leave the line out. It stays in your lyrics. Listen to check.",
  },
} as const;

export function LyricsTrack({
  audio,
  storageKey,
  onTextChange,
  onShownChange,
  follow = true,
}: {
  audio?: PcmAudio;
  storageKey: string;
  /** The chart as written: every line, skipped or not. The editors use it. */
  onTextChange?: (text: string) => void;
  /** The chart as the stage and audience show it, without the lines marked skipped on this take (spec 240). */
  onShownChange?: (shown: string, from: string) => void;
  follow?: boolean;
}) {
  const [language, setLanguage] = useState(() => lyricsOptions(storageKey).language);
  const [text, setText] = useState(() => getSetting(storageKey, ":lyrics"));
  const job = useLyricsJobs((s) => s.jobs[storageKey]);
  const status = job?.status ?? "";
  const busy = job?.busy ?? false;
  const [error, setError] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [pasted, setPasted] = useState("");
  const [choice, setChoice] = useState<LyricsChoice>(loadLyricsChoice);
  // Bumped when a line is marked checked, skipped or sung, since the marks live in the song's options rather than in state.
  const [, setChecked] = useState(0);
  const activeLine = useRef<HTMLParagraphElement>(null);
  const available = useMemo(() => hasSignal(audio), [audio]);
  // Read on each render: the source and the replaced chart change when a job saves or the performer restores.
  const options = readOptions<Record<string, unknown>>(storageKey, {});
  const source = chartSourceOf(options);
  const previous = previousChartOf(options);
  const timings = lyricTimingsOf(options);
  const takes = lyricTakesOf(options);
  // The button names the model, so the choice above it is never a surprise.
  const modelLabel = findLyricsModel(choice.model)?.label ?? "Better";
  const lines = useMemo(
    () =>
      text
        .split(/\r?\n/)
        .flatMap((line) => {
          const match = /^\[(\d+):([0-5]\d(?:\.\d+)?)\]\s*(.*)$/.exec(line);
          return match ? [{ time: Number(match[1]) * 60 + Number(match[2]), text: match[3], key: lyricLineKey(line) }] : [];
        })
        .sort((a, b) => a.time - b.time),
    [text],
  );
  const repeated = useMemo(() => repeatedLyricWords(lines), [lines]);
  const toCheck = lines.filter((line) => lineNeedsCheck(timings[line.key])).length;
  const active = useActiveIndex(useMemo(() => lines.map((line) => line.time), [lines]));
  useEffect(() => {
    if (follow) activeLine.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [active, follow]);
  useEffect(() => {
    onTextChange?.(text);
  }, [text, onTextChange]);
  const shown = takeLyrics(text, takes);
  useEffect(() => {
    onShownChange?.(shown, text);
  }, [shown, text, onShownChange]);
  const take = (line: string, value: LyricTake | null) => {
    try {
      setLyricTake(storageKey, line, value);
      setChecked((n) => n + 1);
    } catch {
      setError("Could not save what you heard on that line.");
    }
  };
  const save = (value: string) => {
    setText(value);
    if (job) useLyricsJobs.setState((s) => ({ jobs: { ...s.jobs, [storageKey]: { ...s.jobs[storageKey], text: value } } }));
    try {
      setSetting(storageKey, ":lyrics", value);
      markLyricsEdited(storageKey);
    } catch {
      setError("Could not save lyrics locally. Export them to keep a copy.");
    }
  };
  useEffect(() => {
    try {
      setText(getSetting(storageKey, ":lyrics"));
    } catch {
      setText("");
    }
    setError("");
    setLanguage(lyricsOptions(storageKey).language);
  }, [storageKey]);
  useEffect(() => {
    if (job?.text !== undefined) setText(job.text);
  }, [job?.text]);
  const transcribe = (pastedText?: string) => {
    if (audio && available) {
      setError("");
      void generateLyrics(storageKey, audio, { ...choice, language }, pastedText);
    }
  };
  return (
    <section aria-label="Lyrics text track" className="space-y-3 rounded border border-seam p-4">
      <h3 className="font-semibold">Lyrics text track · from vocals</h3>
      <HelpNote>
        <p>
          Empty lyrics are generated from the vocals stem when you open Performance. You can switch tabs while transcription runs. Transcription runs on this
          computer after a one-time model download; singing can be misheard. Your chart and MIDI cues are kept separately.
        </p>
      </HelpNote>
      {!!text && <p className="text-sm text-silkscreen-3">{SOURCE_NOTE[source]}</p>}
      {confirming && (
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <span>Replace these lyrics? You can restore them afterwards.</span>
          <Button
            onClick={() => {
              setConfirming(false);
              transcribe();
            }}
          >
            Replace lyrics
          </Button>
          <Button variant="outline" onClick={() => setConfirming(false)}>
            Keep them
          </Button>
        </div>
      )}
      <section aria-label="Lyrics model" className="flex flex-col gap-2">
        <h3 className="text-sm font-semibold">Lyrics model</h3>
        <LyricsModelPicker
          choice={choice}
          disabled={busy}
          onChange={(next) => {
            setChoice(next);
            saveLyricsChoice(next);
          }}
        />
      </section>
      <div className="flex flex-wrap items-center gap-3">
        <label>
          Lyrics language{" "}
          <select
            aria-label="Lyrics language"
            className="ml-2 rounded border border-seam bg-background p-2"
            disabled={busy}
            value={language}
            onChange={(e) => {
              const next = e.target.value as LyricsLanguage;
              setLanguage(next);
              try {
                setSetting(storageKey, ":options", JSON.stringify({ ...readOptions(storageKey, {}), lyricsLanguage: next }));
              } catch {
                setError("Could not save language preference.");
              }
            }}
          >
            {LYRIC_LANGUAGES.map((value) => (
              <option key={value} value={value}>
                {value === "auto" ? "Detect automatically" : value[0].toUpperCase() + value.slice(1)}
              </option>
            ))}
          </select>
        </label>
        <Button
          disabled={!available || busy}
          onClick={() => {
            // Lyrics from before 0.9.2 do not say who wrote them, so the performer confirms before they are replaced.
            if (text && source === "unknown") setConfirming(true);
            else transcribe();
          }}
        >
          {`${text ? "Transcribe again" : "Generate lyrics from vocals"} (${modelLabel})`}
        </Button>
        {text && source === "aligned" && (
          <Button variant="outline" disabled={!available || busy} onClick={() => transcribe(lrcTexts(text).join("\n"))}>
            Time my lyrics again
          </Button>
        )}
        {previous && (
          <Button
            variant="outline"
            disabled={busy}
            onClick={() => {
              if (restoreLyricsChart(storageKey)) setText(getSetting(storageKey, ":lyrics"));
            }}
          >
            Restore the previous lyrics
          </Button>
        )}
        {busy && (
          <Button variant="outline" onClick={() => cancelLyrics(storageKey)}>
            Cancel transcription
          </Button>
        )}
        <Button
          variant="outline"
          disabled={!text}
          onClick={() =>
            void host.song
              .saveFiles([{ name: "lyrics.lrc", bytes: new TextEncoder().encode(text) }], "Export lyrics text track")
              .catch((e) => setError(String(e)))
          }
        >
          Export lyrics
        </Button>
      </div>
      <details>
        <summary>Paste lyrics and time them</summary>
        <HelpNote>
          <p>One line per lyric line; a blank line starts a new section. Your words are kept exactly as typed. Only the timing comes from the vocals.</p>
        </HelpNote>
        <textarea
          aria-label="Pasted lyrics"
          className="min-h-32 w-full rounded border border-seam bg-transparent p-2"
          disabled={busy}
          value={pasted}
          onChange={(e) => setPasted(e.target.value)}
        />
        <Button disabled={!available || busy || !pasted.trim()} onClick={() => transcribe(pasted)}>
          Time pasted lyrics
        </Button>
      </details>
      {!available && <p>Split the song to get a vocals stem with audio before generating lyrics.</p>}
      <p role="status">{status || (!text ? "No lyrics yet. Generate them from vocals, or import a lyric chart below." : "")}</p>
      {(error || job?.error) && (
        <p role="alert" className="text-red-400">
          {error || job?.error}
        </p>
      )}
      {!!text && (
        <>
          {toCheck > 0 && (
            <p className="text-sm text-silkscreen-2">
              {toCheck} line{toCheck === 1 ? "" : "s"} to check. “check” lines sit between their neighbours, “transcript” lines were timed from the
              transcript and “not sung” lines seem to be left out of this recording. Listen to each, fix its time if needed, then mark it checked. A line this take leaves out can be marked skipped on this take: it stays in
              your lyrics and leaves the stage and audience views.
            </p>
          )}
          <div aria-label="Transcribed lyrics" className="max-h-64 overflow-auto text-2xl leading-relaxed">
            {lines.length ? (
              lines.map((line, i) => {
                const timing = timings[line.key];
                const mark = timing && timing !== "aligned" ? TIMING_MARK[timing] : null;
                const heard = takes[line.key];
                // A line the chart sings more than once may be timed into the wrong repeat, and a line the take seems to leave out may be skipped.
                const askTake = !heard && !!line.text && (timing === "not-sung" || repeated.has(repeatKey(line.text)));
                return (
                  <p
                    key={i}
                    ref={i === active ? activeLine : undefined}
                    className={`${i === active ? "rounded bg-white/10 font-bold" : "text-silkscreen-3"}${heard === "skipped" ? " line-through opacity-60" : ""}`}
                  >
                    {line.text}
                    {heard && line.text && (
                      <span className="ml-3 inline-flex items-center gap-2 align-middle text-xs font-normal">
                        <span
                          title={
                            heard === "skipped"
                              ? "You heard this take leave the line out here. It stays in your lyrics but not on stage or the audience screen."
                              : "You heard this line sung here."
                          }
                          className="rounded border border-seam px-1.5 py-0.5 text-silkscreen-2"
                        >
                          {heard === "skipped" ? "skipped on this take" : "sung here"}
                        </span>
                        <button
                          type="button"
                          className="underline"
                          aria-label={heard === "skipped" ? `“${line.text}” is sung here` : `“${line.text}” is skipped on this take`}
                          onClick={() => take(line.key, heard === "skipped" ? "sung" : "skipped")}
                        >
                          {heard === "skipped" ? "Sung here" : "Skipped on this take"}
                        </button>
                      </span>
                    )}
                    {askTake && !mark && (
                      <span className="ml-3 inline-flex items-center gap-2 align-middle text-xs font-normal">
                        <button
                          type="button"
                          className="underline"
                          title="This line is sung more than once. If this take leaves it out here, it leaves the stage and audience views. Your lyrics keep it."
                          aria-label={`“${line.text}” is skipped on this take`}
                          onClick={() => take(line.key, "skipped")}
                        >
                          Skipped on this take
                        </button>
                      </span>
                    )}
                    {mark && line.text && !heard && (
                      <span className="ml-3 inline-flex items-center gap-2 align-middle text-xs font-normal">
                        <span title={mark.title} className="rounded border border-seam px-1.5 py-0.5 text-silkscreen-2">
                          {mark.label}
                        </span>
                        {askTake && (
                          <button type="button" className="underline" aria-label={`“${line.text}” is skipped on this take`} onClick={() => take(line.key, "skipped")}>
                            Skipped on this take
                          </button>
                        )}
                        <button
                          type="button"
                          className="underline"
                          aria-label={`Mark “${line.text}” checked`}
                          onClick={() => {
                            try {
                              markLyricLineChecked(storageKey, line.key);
                              setChecked((n) => n + 1);
                            } catch {
                              setError("Could not save that the line was checked.");
                            }
                          }}
                        >
                          Checked
                        </button>
                      </span>
                    )}
                  </p>
                );
              })
            ) : (
              <p className="whitespace-pre-wrap">{text}</p>
            )}
          </div>
          <details>
            <summary>Edit transcribed words and timestamps</summary>
            <textarea
              aria-label="Lyrics text track editor"
              className="min-h-48 w-full rounded border border-seam bg-transparent p-2 font-mono"
              disabled={busy}
              value={text}
              onChange={(e) => save(e.target.value)}
            />
          </details>
        </>
      )}
    </section>
  );
}
