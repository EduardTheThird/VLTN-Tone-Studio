// The Band panel's state: the stored band settings, beat grid and notes, the song it is for, and what follows from them (the section
// plans, the chords, whether the panel is busy). The panel's actions are in the other use-band-*.ts hooks, which take this state.
import { detectMissingParts } from "@/song/band/detect";
import { pcmMemoryShape } from "@/song/audio/playback-pcm";
import { useEffect, useMemo, useRef, useState } from "react";
import { selectWholeSongStems, useSong } from "@/song/store";
import { planSections, WHOLE_SONG_ID, type BandSettings, type FollowSource, type RenderedKind } from "@/song/band/arrangement";
import type { NoteEvent } from "@/song/band/note";
import type { RhythmSnapshot } from "@/song/band/rhythm-export";
import { fixedBeatGrid, type BeatGrid } from "@/song/band/beat-grid";
import { startDrumPatternCheck } from "@/song/band/drum-pattern-client";
import type { ChordAtBeat } from "@/song/band/harmony";
import { bandHarmony, followSourcesIn } from "@/song/band/request";
import { barBeats } from "@/song/band/timing";
import { parseChart, type Cue } from "@/song/performance/chart";
import type { Chord } from "@/song/performance/chords";
import { readStoredBand, writeStoredBand } from "@/song/band/stored";
import type { BandNotes } from "@/song/band/stored-notes";
import { useSongSettingsRevision } from "@/song/performance/use-song-settings";
import { useBandRefreshStatus } from "@/song/band/refresh";
import { readOptions } from "@/song/performance/settings";
import { readNoThird } from "@/song/performance/key";
import { useSongLibrary } from "@/song/library";
import { bandAudioId } from "@/song/band/dependencies";
import { chartChordEvents } from "@/song/band/harmony";
import { useMidiConfiguration } from "@/song/performance/midi-configuration";
import { partKeysOf } from "@/song/band/part-choice";
import { asNotice, hasGeneratedParts, type BandNotice } from "../band-status";
import type { PendingRendered } from "../band-panel-helpers";
import { useBandPanel } from "../band-panel-state";
import type { BandSectionRow } from "../BandSections";
import { type PreviewChoice, type PreviewVersion } from "../BandFooter";
import type { BandPanelProps } from "../BandPanel";

/** The Band panel's state for one song. Remounted for each song (the panel is keyed by the song). */
export function useBandState({
  songKey,
  playing,
  audioPlaying = playing,
  chart,
  chords,
  sections,
  beats,
  bpm,
  firstBeat,
  typedTempo = false,
  onMetronome,
  getPosition,
  onPlayFrom,
  partChoices,
  pedalCues,
  onOpenMidi,
  onPartChoice,
  bassLine = null,
  sectionHints = [],
  libraryKey,
}: BandPanelProps) {
  // On by default when the tempo was set by hand: the beat is then found near it, not from the tracker's own pick.
  const [useMyTempo, setUseMyTempo] = useState(true);
  const [stored] = useState(() => readStoredBand(songKey));
  const defaultDrumPattern = useRef(!useSong.getState().source?.libraryId && readOptions<Record<string, unknown>>(songKey, {}).band === undefined);
  const [basicDrums, setBasicDrums] = useState(stored.basicDrums);
  const [settings, setSettings] = useState<BandSettings>(stored.settings);
  // The latest settings for the steps that finish later (a render, a rendered file), which would otherwise write the settings they started with.
  const settingsRef = useRef<BandSettings>(stored.settings);
  const [pendingRendered, setPendingRendered] = useState<PendingRendered | null>(null);
  const [confirmClean, setConfirmClean] = useState<{ question: string; run(): void } | null>(null);
  const [confirmReplace, setConfirmReplace] = useState<{ kinds: RenderedKind[]; run(): void } | null>(null);
  const [grid, setGrid] = useState<BeatGrid | null>(stored.grid);
  const settingsVersion = useSongSettingsRevision(songKey);
  const automaticPromise = useRef<Promise<void> | null>(null);
  const appliedInputs = useRef<string | null>(null);
  const requestedInputs = useRef<string | null>(null);
  const failedInputs = useRef<string | null>(null);
  const musicalTempo = useRef({ bpm, firstBeat, beats });
  const [outOfDate, setOutOfDate] = useState(stored.outOfDate);
  const [notices, setNoticeList] = useState<BandNotice[]>([]);
  const setNotices = (list: readonly (string | BandNotice)[]) => setNoticeList(list.map(asNotice));
  const [work, setWork] = useState<string | null>(null);
  const dialogOpen = useBandPanel((s) => s.open);
  const [selected, setSelected] = useState<number | null>(null);
  // What the running preview is, for the footer ("Previewing Chorus (8 bars)…"), or null when none plays.
  const [previewing, setPreviewing] = useState<string | null>(null);
  const [styleAuditioning, setStyleAuditioning] = useState(false);
  const auditionChords = useRef<{ source: typeof source; chords: Chord[] } | null>(null);
  // The section menu's choice: a row index as text, "playhead", or null for the selected row (the first when none is selected).
  const [previewAt, setPreviewAt] = useState<string | null>(null);
  const [previewLength, setPreviewLength] = useState<PreviewChoice>("whole");
  const [previewVersion, setPreviewVersion] = useState<PreviewVersion>("proposed");
  const [acrossTransition, setAcrossTransition] = useState(false);
  // True after a Generate that went through, until the next action. The footer then offers Close and Play from.
  const [done, setDone] = useState(false);
  // True while Find the beat runs, so its progress stays in the beat grid section and the footer shows the rest.
  const [finding, setFinding] = useState(false);
  const show = useBandPanel((s) => s.show);
  const tab = useBandPanel((s) => s.tab);
  const setTab = useBandPanel((s) => s.setTab);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [undoBandEdit, setUndoBandEdit] = useState<{ label: string; run(): void } | null>(null);
  const [confirmUnlock, setConfirmUnlock] = useState<{ name: string; run(): void } | null>(null);
  // The notes of the last Generate, kept so they can be exported as a MIDI file.
  // The notes saved with the song at the last Generate, for the part view. Songs generated before they were kept have none.
  const [savedNotes, setSavedNotes] = useState<BandNotes | null>(stored.notes);
  const [lastNotes, setLastNotes] = useState<{ drums: NoteEvent[]; bass: NoteEvent[]; keys?: NoteEvent[]; synth?: NoteEvent[] } | null>(null);
  const [rhythmOpen, setRhythmOpen] = useState(false);
  const [rhythmGeneration, setRhythmGeneration] = useState<{
    snapshot: RhythmSnapshot;
    source: typeof source;
    stems: typeof stems;
    inputs: string;
  } | null>(null);
  const job = useRef<{ cancel(): void } | null>(null);
  const active = useRef(true);
  const stopPreview = useRef<(() => void) | null>(null);
  const playingNow = useRef(audioPlaying);
  useEffect(() => {
    playingNow.current = audioPlaying;
  }, [audioPlaying]);
  useEffect(() => {
    if (!dialogOpen || playing) {
      stopPreview.current?.();
      stopPreview.current = null;
      setPreviewing(null);
      if (playing || !automaticPromise.current) job.current?.cancel();
    }
  }, [dialogOpen, playing]);
  useEffect(() => {
    useBandRefreshStatus.setState({ key: songKey, message: work ?? "" });
    return () => {
      if (useBandRefreshStatus.getState().key === songKey) useBandRefreshStatus.setState({ key: "", message: "" });
    };
  }, [songKey, work]);
  useEffect(() => {
    active.current = true;
    useSong.getState().checkMissingParts();
    return () => {
      active.current = false;
      job.current?.cancel();
      stopPreview.current?.();
    };
  }, []);

  const source = useSong((s) => s.source);
  const stems = useSong(selectWholeSongStems);
  const tracks = useSong((s) => s.tracks);
  const checkedMissing = useSong((s) => s.missingParts);
  const piano = stems?.piano;
  const keysPresence = useMemo(() => (source && piano ? detectMissingParts(source.audio, { piano }, sections) : null), [source, piano, sections]);
  const missing =
    checkedMissing && keysPresence
      ? { ...checkedMissing, keys: keysPresence.keys, absentSections: { ...checkedMissing.absentSections, keys: keysPresence.absentSections.keys } }
      : checkedMissing;
  const drumsStem = stems?.drums;
  const hasOriginalDrums = !!drumsStem && missing?.drums !== "absent";
  const cues = useMemo<Cue[]>(() => {
    try {
      return parseChart(chart, useMidiConfiguration.getState().macros);
    } catch {
      return [];
    }
  }, [chart]);
  const songEnd = source ? pcmMemoryShape(source.audio).frames / source.audio.sampleRate : 0;
  const plans = useMemo(() => planSections(sections, songEnd, settings, sectionHints), [sections, songEnd, settings, sectionHints]);
  const checkingDrumPattern = defaultDrumPattern.current && !!source && !source.libraryId && !!drumsStem && missing?.drums === "present" && !playing;
  useEffect(() => {
    if (!checkingDrumPattern || !drumsStem) return;
    const checkedGrid = grid ?? (typedTempo ? fixedBeatGrid(bpm, firstBeat, beats, songEnd) : null);
    const check = startDrumPatternCheck(drumsStem, { grid: checkedGrid, plans, beats, tempoHint: bpm });
    let current = true;
    void check.done.then((basic) => {
      if (!current || !defaultDrumPattern.current || useSong.getState().source !== source || source?.libraryId) return;
      defaultDrumPattern.current = false;
      const next: BandSettings = { ...settingsRef.current, drumPattern: "auto", bassFrom: "auto" };
      settingsRef.current = next;
      setSettings(next);
      setBasicDrums(basic);
      writeStoredBand(songKey, { band: next, bandBasicDrums: basic });
    });
    return () => {
      current = false;
      check.cancel();
    };
  }, [checkingDrumPattern, drumsStem, source, grid, typedTempo, bpm, firstBeat, beats, songEnd, plans, songKey]);
  // A song marked with no clear third plays its detected triads as power chords; the strip shows the harmony the parts are written from.
  const noThird = useMemo(() => readNoThird(readOptions<Record<string, unknown>>(songKey, {})), [songKey, settingsVersion]);
  const harmony = useMemo<ChordAtBeat[]>(
    () => (grid ? bandHarmony({ grid, cues, chords, songEnd, settings, bassLine, noThird }, plans) : []),
    [grid, cues, chords, songEnd, settings, bassLine, plans, noThird],
  );
  const libraryBusy = useSongLibrary((state) => state.busy);
  const busy = work !== null;
  // With no song there is nothing to find a beat in or to render, so every action waits for one.
  const blocked = busy || libraryBusy || playing || source === null || checkingDrumPattern;
  // Audio bookkeeping changes after Generate are not musical edits. Everything that determines the notes belongs to this key.
  const generationInputs = (using: BandSettings) => {
    // What a part was rendered with is a result of Generate, not an input to it.
    const { firstNote: _firstNote, rendered: _rendered, renderedTone: _renderedTone, ...musical } = using;
    const originalAudio = Object.entries(stems ?? {})
      .filter(([key]) => tracks?.[key]?.kind !== "user")
      .map(([key, audio]) => [key, audio ? bandAudioId(audio) : null]);
    return JSON.stringify([
      source && bandAudioId(source.audio),
      originalAudio,
      grid,
      chartChordEvents(cues),
      chords,
      sections,
      sectionHints,
      bassLine,
      musical,
    ]);
  };
  const rhythmFresh =
    rhythmGeneration !== null &&
    rhythmGeneration.source === source &&
    rhythmGeneration.inputs === generationInputs(settings) &&
    Object.keys(rhythmGeneration.stems ?? {}).length === Object.keys(stems ?? {}).length &&
    Object.entries(rhythmGeneration.stems ?? {}).every(([kind, audio]) => audio === stems?.[kind]);
  const generated = hasGeneratedParts(tracks);
  const partKeys = partKeysOf(tracks ?? {}, stems);
  const followSources: FollowSource[] = ["auto", ...(followSourcesIn(stems) as FollowSource[])];

  const rows: BandSectionRow[] = plans.map((plan) => {
    const section = sections.find((candidate) => candidate.id === plan.sectionId);
    const override = settings.sections[plan.sectionId ?? WHOLE_SONG_ID] ?? {};
    return {
      plan,
      name: plan.sectionId === null ? "Whole song" : (section?.name ?? "Section"),
      choice: override.bassPart ?? "auto",
      override,
      color: section?.color,
      bars: grid ? Math.max(1, Math.round(((plan.end - plan.start) * grid.bpm) / 60 / barBeats(grid))) : null,
    };
  });

  /** The row the part view shows: the selected one, or the first. */
  const shownRow = rows[Math.min(selected ?? 0, Math.max(0, rows.length - 1))];
  return {
    songKey,
    playing,
    audioPlaying,
    chart,
    chords,
    sections,
    beats,
    bpm,
    firstBeat,
    typedTempo,
    onMetronome,
    getPosition,
    onPlayFrom,
    partChoices,
    pedalCues,
    onOpenMidi,
    onPartChoice,
    bassLine,
    sectionHints,
    libraryKey,
    useMyTempo,
    setUseMyTempo,
    stored,
    defaultDrumPattern,
    basicDrums,
    setBasicDrums,
    settings,
    setSettings,
    settingsRef,
    pendingRendered,
    setPendingRendered,
    confirmClean,
    setConfirmClean,
    confirmReplace,
    setConfirmReplace,
    grid,
    setGrid,
    settingsVersion,
    automaticPromise,
    appliedInputs,
    requestedInputs,
    failedInputs,
    musicalTempo,
    outOfDate,
    setOutOfDate,
    notices,
    setNoticeList,
    setNotices,
    work,
    setWork,
    dialogOpen,
    selected,
    setSelected,
    previewing,
    setPreviewing,
    styleAuditioning,
    setStyleAuditioning,
    auditionChords,
    previewAt,
    setPreviewAt,
    previewLength,
    setPreviewLength,
    previewVersion,
    setPreviewVersion,
    acrossTransition,
    setAcrossTransition,
    done,
    setDone,
    finding,
    setFinding,
    show,
    tab,
    setTab,
    confirmRemove,
    setConfirmRemove,
    undoBandEdit,
    setUndoBandEdit,
    confirmUnlock,
    setConfirmUnlock,
    savedNotes,
    setSavedNotes,
    lastNotes,
    setLastNotes,
    rhythmOpen,
    setRhythmOpen,
    rhythmGeneration,
    setRhythmGeneration,
    job,
    active,
    stopPreview,
    playingNow,
    source,
    stems,
    tracks,
    checkedMissing,
    piano,
    keysPresence,
    missing,
    drumsStem,
    hasOriginalDrums,
    cues,
    songEnd,
    plans,
    checkingDrumPattern,
    harmony,
    libraryBusy,
    busy,
    blocked,
    generationInputs,
    rhythmFresh,
    generated,
    partKeys,
    followSources,
    rows,
    shownRow,
  };
}

export type BandState = ReturnType<typeof useBandState>;
