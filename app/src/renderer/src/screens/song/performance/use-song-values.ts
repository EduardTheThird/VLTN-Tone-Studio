// The values the Performance screen edits for the open song: tempo, meter, lead-in, click sounds, sections, chart, transpose and capo,
// the MIDI file and timecode offset. Each starts from the song's saved options; the savers write them back.
import { useCallback, useMemo, useState, type RefObject } from "react";
import type { ClockSource } from "@/song/performance/beat-clock";
import type { readRigTempo } from "@/song/performance/rig-tempo";
import { midiFileFromOptions, type MidiFileOption } from "@/song/performance/smf";
import { clampCapo } from "@/song/performance/speed";
import { shownLyricsFor } from "@/song/performance/lyrics-chart";
import type { ChartMetadata } from "@/song/performance/import/import-result";
import { bassOf, harmonyNameOf, harmonyOf } from "@/song/analysis/analysis-audio";
import type { PerformanceSession } from "@/song/performance/session";
import {
  ownClickSounds,
  readClickSoundDefaults,
  resolveClickSounds,
  saveClickSoundDefaults,
  type ClickSounds,
  type ClickSoundsOwn,
} from "@/song/performance/click-sound";
import { isMetronomeMode, readGlobalMetronome, type MetronomeMode } from "@/song/performance/rhythm";
import { parseSections, type Section } from "@/song/performance/sections";
import { ownLeadIn, readLeadInDefaults, resolveLeadIn, saveLeadInDefaults, type LeadIn, type LeadInKey, type LeadInOwn } from "@/song/performance/lead-in";
import type { StemName } from "@/song/types";
import { getSetting, readOptions, setSetting } from "@/song/performance/settings";
import { readTempoSource, type TempoSource } from "@/song/performance/tempo-source";
import { parseAnalysis } from "@/song/analysis/song-analysis";
import type { DetectedSection } from "@/song/analysis/sections";
import type { BassLineBeat } from "@/song/analysis/bass-line";
import type { SilenceEnds } from "@/song/analysis/silence";
import { useSongLibrary } from "@/song/library";
import { loudnessFromOptions, type SongLoudness } from "@/song/audio/loudness";
import type { ChartView } from "@shared/song-library";
import type { PerformanceSong } from "./use-performance-song";
import { useStableCallback } from "./use-stable-callback";

export function readNumber(raw: string, fallback: number, min: number, max: number): number {
  const n = raw === "" ? NaN : Number(raw);
  return Number.isFinite(n) && n >= min && n <= max ? n : fallback;
}

/**
 * The song's editable values and their savers. The session is created after these values, from them, so the savers reach it through
 * `sessionRef`; they only run from events and effects, when it is there.
 */
export function useSongValues(song: PerformanceSong, sessionRef: RefObject<PerformanceSession | null>) {
  const { key, options, source, stems } = song;
  const fail = (e: unknown) => sessionRef.current?.fail(e);
  const saveClockSource = (choice: ClockSource) => {
    try {
      setSetting(key, ":options", JSON.stringify({ ...readOptions(key, {}), clockFollows: choice }));
    } catch (e) {
      fail(e);
    }
  };
  // Sections are part of the song; their live changes are not saved (see sections.ts).
  const [sectionList, setSectionList] = useState<Section[]>(() => parseSections(options.sections));
  // The sections the song analysis suggested most recently. They are applied only to a song with no sections; otherwise the editor offers them.
  const [suggested, setSuggested] = useState<DetectedSection[]>(() => parseAnalysis(readOptions<Record<string, unknown>>(key, {}).analysis)?.sections ?? []);
  // The bass note the bass stem plays on each beat. The Band panel takes its bass notes from it when the setting says Original bass.
  const [bassLine, setBassLine] = useState<BassLineBeat[] | null>(null);
  const [selectedChord, setSelectedChord] = useState<string | null>(null);
  const [lyrics, setLyrics] = useState("");
  // The lyrics as the stage and audience show them: without the lines the performer heard this take skip (spec 240).
  // Kept with the chart it was made from, so a chart that changed since shows whole until the lyrics track reports again.
  const [shownTake, setShownTake] = useState<{ from: string; shown: string } | null>(null);
  const shownLyrics = shownLyricsFor(lyrics, shownTake);
  const setShownLyrics = useCallback((shown: string, from: string) => setShownTake({ from, shown }), []);
  const [chart, setChart] = useState(() => getSetting(key, ""));
  // A saved song with a PDF shows the PDF unless the performer chose the text chart for it.
  const [chartView, setChartView] = useState<ChartView>(() => (getSetting(key, ":chart") === "text" ? "text" : "pdf"));
  const [bpm, setBpm] = useState(() => readNumber(getSetting(key, ":bpm"), 120, 30, 300)),
    [tempoSource, setTempoSource] = useState<TempoSource | null>(() => readTempoSource(options)),
    [beats, setBeats] = useState(options.beats),
    [, setBeatsManual] = useState(() => options.beatsSource === "manual"),
    [shift, setShift] = useState(options.shift),
    [capo, setCapo] = useState(() => clampCapo(options.capo));

  const [volume, setVolume] = useState(options.volume);
  const [firstBeat, setFirstBeat] = useState(() =>
    typeof options.firstBeat === "number" && Number.isFinite(options.firstBeat) && options.firstBeat >= 0 ? options.firstBeat : 0,
  );
  const [metronome, setMetronome] = useState<MetronomeMode>(() => (isMetronomeMode(options.metronomeMode) ? options.metronomeMode : readGlobalMetronome()));
  // A song's own lead-in values; "" means the global default.
  const [lead, setLead] = useState<LeadInOwn>(() => ({
    countInBars: ownLeadIn("countInBars", options.countInBars),
    preRollBeats: ownLeadIn("preRollBeats", options.preRollBeats),
    startDelay: ownLeadIn("startDelay", options.startDelay),
  }));
  const [leadDefaults, setLeadDefaults] = useState<LeadIn>(readLeadInDefaults);
  const leadIn = useMemo(() => resolveLeadIn(lead, leadDefaults), [lead, leadDefaults]);
  const setLeadOwn = (key: LeadInKey, value: number | "") => setLead((current) => ({ ...current, [key]: value }));
  const setLeadDefault = (key: LeadInKey, value: number) => {
    const next = { ...leadDefaults, [key]: value };
    setLeadDefaults(next);
    try {
      saveLeadInDefaults(next);
    } catch (e) {
      fail(e);
    }
  };
  // The metronome's and the count-in's sounds, the same way: a song's own value ("" uses the default) over a global default.
  const [soundOwn, setSoundOwn] = useState<ClickSoundsOwn>(() => ownClickSounds(options));
  // Spoken section calls on the click output (spec 230), saved for each song and off until the performer turns them on.
  const [sectionCalls, setSectionCalls] = useState(() => readOptions<{ sectionCalls?: unknown }>(key, {}).sectionCalls === true);
  const [soundDefaults, setSoundDefaults] = useState<ClickSounds>(readClickSoundDefaults);
  const sounds = useMemo(() => resolveClickSounds(soundOwn, soundDefaults), [soundOwn, soundDefaults]);
  const setSoundDefault = (next: ClickSounds) => {
    setSoundDefaults(next);
    try {
      saveClickSoundDefaults(next);
    } catch (e) {
      fail(e);
    }
  };
  const [shapeVersion, setShapeVersion] = useState(0);
  const [chordChoice, setChordChoice] = useState<StemName | "">(options.chordChoice);
  // The audio the chords are read from, and the bass, as the song analysis reads them, so the screen shows what a run would find.
  const harmony = useMemo(() => (source ? harmonyOf(stems, source.audio, chordChoice) : null), [source, stems, chordChoice]);
  const automaticSource = useMemo(() => (source ? harmonyNameOf(stems) : ""), [source, stems]);
  const bass = useMemo(() => bassOf(stems), [stems]);
  // The song's MIDI file is saved with its options, so it is read back here when the song is shown.
  const [midiFile, setMidiFile] = useState<MidiFileOption | null>(() => midiFileFromOptions(options));
  const saveRigTempo = useStableCallback((value: ReturnType<typeof readRigTempo>) => {
    setSetting(key, ":options", JSON.stringify({ ...readOptions(key, {}), rigTempo: value ?? undefined }));
  });
  // The song's MIDI timecode offset, saved with its options. Empty means 00:00:00:00.
  const [timecodeOffset, setTimecodeOffset] = useState(options.timecodeOffset);
  const saveTimecodeOffset = useStableCallback((value: string) => {
    setTimecodeOffset(value);
    try {
      setSetting(key, ":options", JSON.stringify({ ...readOptions(key, {}), timecodeOffset: value || undefined }));
    } catch (e) {
      fail(e);
    }
  });
  const saveMidiFile = useStableCallback((file: MidiFileOption | null) => {
    setMidiFile(file);
    try {
      setSetting(key, ":options", JSON.stringify({ ...readOptions(key, {}), midiFile: file ?? undefined }));
    } catch (e) {
      fail(e);
    }
  });
  // The key the chord names are spelled by, from the SongKey readout (its override, then the library key, then a strong estimate).
  const [spellingKey, setSpellingKey] = useState<string | undefined>();
  // Bumped when the reader's Solo scale dialog saves, so the This song section reads the choice again.
  const [soloVersion, setSoloVersion] = useState(0);
  // A meter the performer picked is kept; only a meter that was never chosen is changed by the analysis.
  // A meter the performer picked is manual. The analysis's own choice is recorded as detected, so it can still be changed by it later.
  const changeBeats = (value: number, source: "manual" | "detected" = "manual") => {
    setBeats(value);
    setBeatsManual(source === "manual");
    try {
      setSetting(key, ":options", JSON.stringify({ ...readOptions(key, {}), beatsSource: source }));
    } catch (e) {
      fail(e);
    }
  };
  // Changes the meter. A grid the analysis laid out for the old meter is laid out again, so its downbeat matches; a performer's grid is kept.
  // Every change to the tempo records where it came from. The saved source is what stops the analysis overwriting a tempo the performer chose.
  const changeTempo = useStableCallback((value: number, source: TempoSource) => {
    setBpm(value);
    setTempoSource(source);
    try {
      setSetting(key, ":options", JSON.stringify({ ...readOptions(key, {}), tempoSource: source }));
    } catch (e) {
      fail(e);
    }
  });

  /**
   * Song details read by an import: the tempo and capo become the song's own, and the key and year are saved to its library entry. A
   * title or artist is not changed, since the library does not hold them. The import is refused during playback, so this runs when stopped.
   */
  const applyImportedMetadata = (metadata: ChartMetadata) => {
    if (metadata.tempo !== undefined) changeTempo(metadata.tempo, "chart");
    if (metadata.capo !== undefined) setCapo(clampCapo(metadata.capo));
    const id = source?.libraryId;
    const patch = { ...(metadata.key ? { key: metadata.key } : {}), ...(metadata.year !== undefined ? { year: metadata.year } : {}) };
    if (id && Object.keys(patch).length) void useSongLibrary.getState().organiseSongs([id], patch);
  };

  const saveChartView = (view: ChartView) => {
    setChartView(view);
    try {
      setSetting(key, ":chart", view);
    } catch (e) {
      fail(e);
    }
  };
  // The song analysis fills in what the performer has not set: the tempo here, and the rest as its steps are added. Nothing it finds
  // replaces a value that was chosen, which is why a tempo is applied only when no source is recorded for it.
  const [silence, setSilence] = useState<{ songKey: string; ends: SilenceEnds } | null>(null);
  const saveChart = useStableCallback((value: string) => {
    sessionRef.current?.pause();
    setChart(value);
    try {
      setSetting(key, "", value);
    } catch (e) {
      fail(e);
    }
  });
  // A normalised song is raised or lowered as a whole: every track gets the same gain, so the balance stays as it was mixed.
  const [loudness, setLoudness] = useState<SongLoudness>(() => loudnessFromOptions(getSetting(key, ":options")));

  return {
    saveClockSource,
    sectionList,
    setSectionList,
    suggested,
    setSuggested,
    bassLine,
    setBassLine,
    selectedChord,
    setSelectedChord,
    lyrics,
    setLyrics,
    shownLyrics,
    setShownLyrics,
    chart,
    chartView,
    bpm,
    setBpm,
    tempoSource,
    setTempoSource,
    beats,
    setBeats,
    setBeatsManual,
    shift,
    setShift,
    capo,
    setCapo,
    volume,
    setVolume,
    firstBeat,
    setFirstBeat,
    metronome,
    setMetronome,
    lead,
    leadDefaults,
    leadIn,
    setLeadOwn,
    setLeadDefault,
    soundOwn,
    setSoundOwn,
    sectionCalls,
    setSectionCalls,
    soundDefaults,
    sounds,
    setSoundDefault,
    shapeVersion,
    setShapeVersion,
    chordChoice,
    setChordChoice,
    harmony,
    automaticSource,
    bass,
    midiFile,
    saveRigTempo,
    timecodeOffset,
    saveTimecodeOffset,
    saveMidiFile,
    spellingKey,
    setSpellingKey,
    soloVersion,
    setSoloVersion,
    changeBeats,
    changeTempo,
    applyImportedMetadata,
    saveChartView,
    silence,
    setSilence,
    saveChart,
    loudness,
    setLoudness,
  };
}

export type SongValues = ReturnType<typeof useSongValues>;
