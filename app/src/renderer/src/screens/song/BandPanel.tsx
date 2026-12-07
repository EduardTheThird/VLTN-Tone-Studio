import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { applyBandPreset, BAND_PRESETS, type BandPresetId } from "@/song/band/presets";
import { copySectionChoices, lockSection } from "@/song/band/section-lock";
import type { SectionLevels } from "./BandSectionPad";
import { detectMissingParts } from "@/song/band/detect";
import { pcmMemoryShape } from "@/song/audio/playback-pcm";
import { regenerateSong, regeneratedSettings } from "@/song/band/regenerate";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { host } from "@/host";
import { selectWholeSongStems, useSong } from "@/song/store";
import { sectionKind, partToneOf, TONE_PARTS,
  CURRENT_ENGINE,
  planSections,
  RENDERED_KINDS,
  WHOLE_SONG_ID,
  type BandSettings,
  type FollowSource,
  type RenderedKind,
  type SectionBandHint,
  type SectionOverride,
} from "@/song/band/arrangement";
import { GENERATED_PART_NAMES } from "@/song/band/generated-names";
import type { NoteEvent } from "@/song/band/note";
import { encodeSmf } from "@/song/performance/smf";
import type { RhythmSnapshot } from "@/song/band/rhythm-export";
import { RhythmExportDialog } from "./RhythmExportDialog";
import { startBeatGrid, type BeatGridJob } from "@/song/band/beat-grid-client";
import { loadBeatModel } from "@/song/band/beat-model-files";
import { chordChangeTimesOf, fixedBeatGrid, setGridMeter, type BeatGrid } from "@/song/band/beat-grid";
import { startDrumPatternCheck } from "@/song/band/drum-pattern-client";
import { bandSampleUrls, renderPreview, renderStyleAudition, type BandJob } from "@/song/band/band-client";
import type { ChordAtBeat } from "@/song/band/harmony";
import type { BassOverride } from "@/song/band/bass-overrides";
import {
  bandHarmony,
  bandRequest,
  beatSources,
  chartChordTimes,
  followFor,
  followSourcesIn,
  levelStems,
  keysFromOptions,
  previewMix,
} from "@/song/band/request";
import type { BassLineBeat } from "@/song/analysis/bass-line";
import { applyPartTone } from "@/song/band/part-tone";
import { automaticUpdateBlock, cleanFallbackQuestion, generatedLabel, missingToneFiles } from "@/song/band/tone-check";
import { storedShape } from "@/song/performance/song-shape";
import { renderPartChain } from "@/song/band/bass-chain";
import { bassOf, harmonyInput, harmonyOf } from "@/song/analysis/analysis-audio";
import { startChordDetection } from "@/song/band/chord-detect-client";
import { barBeats } from "@/song/band/timing";
import { sliceAudio } from "@/song/range";
import { guitarAccents, matchRhythm } from "@/song/band/style-match";
import type { RhythmInput } from "./StyleRhythmFinder";
import { withAuditionStyles, type AuditionStyles } from "@/song/band/style-audition";
import { auditionMix, transitionStart } from "@/song/band/audition";
import { findStyle, type StyleId } from "@/song/band/styles";
import { previewWindow, sectionPreviewBars, type PreviewLength } from "@/song/band/band-job";
import type { PcmAudio } from "@/song/types";
import { parseChart, type Cue } from "@/song/performance/chart";
import type { Chord } from "@/song/performance/chords";
import type { Section } from "@/song/performance/sections";
import { readStoredBand, writeStoredBand } from "@/song/band/stored";
import { fromStoredNotes, updatedBandNotes, type BandNotes } from "@/song/band/stored-notes";
import { useSongSettingsRevision } from "@/song/performance/use-song-settings";
import { registerBandRefresh, useBandRefreshStatus } from "@/song/band/refresh";
import { readOptions } from "@/song/performance/settings";
import { tempoFromGrid } from "@/song/performance/tempo-source";
import { useSongLibrary } from "@/song/library";
import { bandAudioId } from "@/song/band/dependencies";
import { chartChordEvents } from "@/song/band/harmony";
import { useMidiConfiguration } from "@/song/performance/midi-configuration";
import { ORIGINAL_PARTS, partKeysOf, type PartChoices } from "@/song/band/part-choice";
import { asNotice, hasGeneratedParts, info, presenceLine, type BandNotice, type PartKind } from "./band-status";
import {
  BAND_ENTRY_ID,
  BASS_TONE_TEXT,
  DRUM_TONE_TEXT,
  PLAYHEAD,
  PLAYHEAD_BARS,
  PLAY_OFFER_MS,
  newSeed,
  ownParts,
  PLAYING_TEXT,
  pendingLineUp,
  playOnce,
  replaceTitle,
  type PendingRendered,
} from "./band-panel-helpers";
import { BAND_TAB_LABELS, BAND_TABS, isBandTab, useBandPanel } from "./band-panel-state";
import type { BandSectionRow } from "./BandSections";
import { BandFooter, PREVIEW_VERSIONS, type PreviewChoice, type PreviewVersion } from "./BandFooter";
import { keptOriginals } from "@/song/band/fade-check";
import { BandTabFeel } from "./BandTabFeel";
import { BandTabNotes } from "./BandTabNotes";
import { BandTabParts } from "./BandTabParts";
import { BandTabSound } from "./BandTabSound";
import { BandTabStyles, type StylePassage } from "./BandTabStyles";
import { BandTabTiming } from "./BandTabTiming";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { decodeAudioFile } from "@/song/decode";
import { MAX_IMPORT_SECONDS } from "@/song/import/import-tracks";
import { checkRenderedLength, firstOnsetSeconds, fitToLength, lineUpOffer } from "@/song/band/rendered";

/** The Band panel's inputs from the Performance screen: the song's chart, chords, sections and metronome. */
export interface BandPanelProps {
  /** The song's performance key, where its band settings and grid are saved. */
  songKey: string;
  /** True while the song or a playlist plays. Every action is disabled then. */
  playing: boolean;
  /** Actual audio playback, separate from a playlist waiting between songs. */
  audioPlaying?: boolean;
  chart: string;
  /** The detected chords, if the chord analysis has finished. */
  chords: Chord[];
  sections: Section[];
  /** The metronome's beats per bar, which is the bar length the beat is found with. */
  beats: number;
  bpm: number;
  firstBeat: number;
  /** True when the performer set the tempo by hand, tapped it or took it from the chart. The beat can then be found from it. */
  typedTempo?: boolean;
  /** Sets the metronome's tempo and first beat. Used by "Set metronome to this tempo". */
  onMetronome(bpm: number, firstBeat: number): void;
  /** The song position now, in seconds. The preview starts here when no section row is selected. */
  getPosition(): number;
  /** Starts playback from a song time, in seconds. Used by "Play from" after Generate. Not shown when not given. */
  onPlayFrom?(seconds: number): void;
  /** Which drums and bass play: the original, the generated track or both. */
  partChoices: PartChoices;
  /** True when the song has automatic RC-10R cues, so its drums can choose the pedal. */
  pedalCues?: boolean;
  /** Opens the MIDI view (the RC-10R setup card is there). */
  onOpenMidi?: () => void;
  /** Changes some parts' choice and updates the mix to match. Works while playing, since it only changes mute levels. */
  onPartChoice(patch: Partial<PartChoices>): void;
  /** The bass note the song's bass stem plays on each beat, from the song analysis. Null when the song has no bass stem or it is not read yet. */
  bassLine?: readonly BassLineBeat[] | null;
  /** The song analysis's sections: where the song's own drums or bass stop, and how loud each is. The plans default to follow them. */
  sectionHints?: readonly SectionBandHint[];
  /** The key saved on the song's library entry. The bass uses it when the performer set no key and the song analysis found none. */
  libraryKey?: string;
}

export { BandPanelButton, type BandPanelButtonProps } from "./BandPanelButton";

/** The Band panel: the song's beat grid, its band settings and sections, and the actions that generate, preview and remove the parts. */
export function BandPanel(props: BandPanelProps) {
  const open = useBandPanel((s) => s.open);
  const show = useBandPanel((s) => s.show);
  return (
    <Dialog open={open} onOpenChange={show}>
      <BandBody key={props.songKey} {...props} />
    </Dialog>
  );
}

function BandBody({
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
  const keysPresence = useMemo(() => source && piano ? detectMissingParts(source.audio, { piano }, sections) : null, [source, piano, sections]);
  const missing = checkedMissing && keysPresence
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
  const harmony = useMemo<ChordAtBeat[]>(
    () => (grid ? bandHarmony({ grid, cues, chords, songEnd, settings, bassLine }, plans) : []),
    [grid, cues, chords, songEnd, settings, bassLine, plans],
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

  const save = (next: BandSettings) => {
    setUndoBandEdit(null);
    settingsRef.current = next;
    setSettings(next);
    setOutOfDate(true);
    writeStoredBand(songKey, { band: next, bandOutOfDate: true });
  };
  /** Saves band settings that are not an edit (the rendered parts and first notes). The parts stay as they are. */
  const commitBand = (next: BandSettings) => {
    settingsRef.current = next;
    setSettings(next);
    writeStoredBand(songKey, { band: next });
  };
  const change = (patch: Partial<BandSettings>) => {
    if (patch.drumPattern !== undefined) defaultDrumPattern.current = false;
    save({ ...settings, ...patch });
  };
  const changeStyle = (id: StyleId) => {
    const next = findStyle(id);
    // A walking bass is only offered for a style that walks, so a walking choice falls back to roots when the style changes away from it.
    save({
      ...settings,
      style: id,
      swing: next?.swingDefault ?? settings.swing,
      bassMode: settings.bassMode === "walking" && !next?.bass.walking ? "roots" : settings.bassMode,
    });
  };
  /** Section edits unlock only after the performer confirms. */
  const editSection = (sectionId: string | null, patch: SectionOverride | null, done?: (next: BandSettings) => void) => {
    const key = sectionId ?? WHOLE_SONG_ID;
    const apply = () => {
      const current = settingsRef.current;
      const sections = { ...current.sections };
      if (patch === null) delete sections[key];
      else {
        const { locked: _, lock: _lock, ...own } = sections[key] ?? {};
        sections[key] = { ...own, ...patch };
      }
      const next = { ...current, sections };
      save(next);
      done?.(next);
    };
    if (settingsRef.current.sections[key]?.locked) {
      setConfirmUnlock({ name: rows.find((row) => row.plan.sectionId === sectionId)?.name ?? "Whole song", run: apply });
    } else apply();
  };
  const changeRow = (sectionId: string | null, patch: SectionOverride) => {
    const existing = settingsRef.current.sections[sectionId ?? WHOLE_SONG_ID];
    if (existing?.drumStyle && patch.style) {
      editSection(sectionId, { ...patch, style: existing.style, drumStyle: patch.style, drumSwing: findStyle(patch.style)?.swingDefault });
    } else {
      editSection(sectionId, patch);
    }
  };
  const resetRow = (sectionId: string | null) => editSection(sectionId, null);

  const copyToSameKind = (sectionId: string | null) => {
    const key = sectionId ?? WHOLE_SONG_ID;
    const source = rows.find((row) => row.plan.sectionId === sectionId);
    if (!settingsRef.current.sections[key] || !source) return;
    const targets = rows.filter((row) => row.plan.sectionId !== null && row.plan.sectionId !== sectionId &&
      sectionKind(row.name) === sectionKind(source.name));
    if (!targets.length) return;
    const apply = () => {
      const current = settingsRef.current;
      const from = current.sections[key];
      if (!from) return;
      const sections = { ...current.sections };
      for (const row of targets) {
        const id = row.plan.sectionId!;
        const { locked: _, lock: _lock, ...target } = sections[id] ?? {};
        sections[id] = copySectionChoices(from, target);
      }
      save({ ...current, sections });
      setUndoBandEdit({ label: "Undo section copy", run: () => save({ ...settingsRef.current, sections: current.sections }) });
    };
    const frozen = targets.filter((row) => row.override.locked);
    if (frozen.length) setConfirmUnlock({ name: frozen.map((row) => row.name).join(", "), run: apply });
    else apply();
  };

  const setPreset = (id: BandPresetId) => {
    const current = settingsRef.current;
    const next = applyBandPreset(current, id);
    const restore = Object.fromEntries(Object.keys(BAND_PRESETS[id].settings).map((key) => [key, current[key as keyof BandSettings]]));
    save(next);
    setUndoBandEdit({ label: "Undo preset", run: () => save({ ...settingsRef.current, ...restore }) });
  };

  const toggleSectionLock = (sectionId: string | null) => {
    const current = settingsRef.current;
    const key = sectionId ?? WHOLE_SONG_ID;
    if (current.sections[key]?.locked) {
      const { locked: _, lock: _lock, ...own } = current.sections[key];
      save({ ...current, sections: { ...current.sections, [key]: own } });
      return;
    }
    const plan = rows.find((row) => row.plan.sectionId === sectionId)?.plan;
    if (!plan || !savedNotes || outOfDate) return;
    const notes = {
      drums: lastNotes?.drums.length ? lastNotes.drums : fromStoredNotes(savedNotes.drums),
      bass: lastNotes?.bass.length ? lastNotes.bass : fromStoredNotes(savedNotes.bass),
      keys: lastNotes?.keys?.length ? lastNotes.keys : fromStoredNotes(savedNotes.keys ?? []),
      synth: lastNotes?.synth?.length ? lastNotes.synth : fromStoredNotes(savedNotes.synth ?? []),
    };
    const lock = lockSection(plan, notes, { ...current, engine: savedNotes.engine, seed: savedNotes.seed });
    const next = { ...current, sections: { ...current.sections, [key]: { ...current.sections[key], locked: true as const, lock } } };
    appliedInputs.current = generationInputs(next);
    commitBand(next);
  };

  const applyGrid = (next: BeatGrid | null) => {
    setGrid(next);
    setOutOfDate(true);
    writeStoredBand(songKey, { beatGrid: next, bandOutOfDate: true });
  };

  /**
   * Runs one action that can fail or be cancelled. An error or a cancel becomes a notice in the panel, and the job and the busy line are
   * cleared, so an action cannot leave the panel busy, and nothing it does closes the dialog.
   */
  const attempt = async (cancelled: string, action: () => Promise<void>) => {
    setDone(false);
    try {
      await action();
    } catch (error) {
      const aborted = error instanceof Error && error.name === "AbortError";
      setNotices([aborted ? cancelled : error instanceof Error ? error.message : String(error)]);
    } finally {
      job.current = null;
      setWork(null);
      setFinding(false);
    }
  };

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

  /** Finds the beat in the song's audio. The drums stem is read when present, else the pitched stems, else the mix. */
  const findBeat = async () => {
    const current = useSong.getState().source;
    if (!current) return setNotices(["Load a song before finding the beat."]);
    setNotices([]);
    setWork("Finding the beat…");
    setFinding(true);
    await attempt("Finding the beat was cancelled.", async () => {
      const found: BeatGridJob = startBeatGrid({
        sources: beatSources(selectWholeSongStems(useSong.getState()), current.audio),
        sampleRate: current.audio.sampleRate,
        beatsPerBar: grid?.beatsPerBar ?? beats,
        // The chart's chord changes, or else the detected chords, so the downbeat follows the chords when the chart has none.
        chordChanges: chartChordTimes(cues).length ? chartChordTimes(cues) : chordChangeTimesOf(chords),
        tempoHint: typedTempo && useMyTempo ? bpm : undefined,
        mix: current.audio,
        loadModel: loadBeatModel,
      });
      job.current = found;
      const next = await found.done;
      if (next.beats.length === 0) setNotices(["No beat was found in this song. Use fixed BPM, or set the tempo by hand."]);
      else applyGrid(grid?.meter ? setGridMeter(next, grid.meter) : next);
    });
  };

  /**
   * Finds chords in the bass-free audio, when the chart and the chord analysis gave none. Null when the step was cancelled. The job is the
   * panel's current job, so Cancel stops it the same way it stops the render.
   */
  const detectChords = async (audio: PcmAudio): Promise<Chord[] | null> => {
    setWork("Detecting chords…");
    const stems = selectWholeSongStems(useSong.getState());
    const detecting = startChordDetection({ ...harmonyInput(harmonyOf(stems, audio)), bass: bassOf(stems), beats: grid?.beats ?? null });
    job.current = detecting;
    try {
      return await detecting.done;
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") return null;
      throw error;
    } finally {
      job.current = null;
    }
  };

  /**
   * Generates the parts. With `only`, just that part is generated and the other part's track is left alone: Back to generated uses this,
   * since the generated audio is not kept, so the part is rendered again.
   */
  /** The song's saved Trim end, so the ending lands on the last full bar before it. */
  const savedTrimEnd = (): number | undefined => storedShape(readOptions<Record<string, unknown>>(songKey, {})).trimEnd;

  const generate = async (requested: BandSettings, only?: RenderedKind) => {
    const using: BandSettings = only ? { ...requested, parts: { drums: only === "drums", bass: only === "bass", ...(only === "keys" ? { keys: true } : {}), ...(only === "synth" ? { synth: true } : {}) } } : requested;
    const current = useSong.getState().source;
    if (!current) return setNotices(["Load a song before generating parts."]);
    if (!grid) return setNotices(["Find the beat first, so the parts have a grid to follow."]);
    if (!RENDERED_KINDS.some((kind) => using.parts[kind])) return setNotices(["Turn on a band part first."]);
    let succeeded = false;
    const startedInputs = generationInputs(requested);
    await attempt("Generating the parts was cancelled. The tracks were not changed.", async () => {
      const input = {
        grid,
        cues,
        chords,
        sections,
        settings: using,
        songEnd,
        trimEnd: savedTrimEnd(),
        lengthFrames: pcmMemoryShape(current.audio).frames,
        sampleUrls: bandSampleUrls(),
        follow: followFor(using, selectWholeSongStems(useSong.getState()), current.audio),
        mix: current.audio,
        originals: levelStems(selectWholeSongStems(useSong.getState())),
        bassLine,
        hints: sectionHints,
        ...keysFromOptions(readOptions<Record<string, unknown>>(songKey, {}), libraryKey),
      };
      const prepared = await regenerateSong(songKey, {
        input,
        explicit: true,
        detectChords: () => detectChords(current.audio),
        onWork: setWork,
        onNotices: setNotices,
        onJob: (rendering) => {
          job.current = rendering;
        },
      });
      const { request, result, drums, bass, keys, synth, notes } = prepared;
      if (!active.current || playingNow.current || useSong.getState().source !== current) return;
      setLastNotes(result.notes);
      // A part that is turned off loses its generated track in the same update as the parts that are applied.
      if (!active.current || playingNow.current || useSong.getState().source !== current) return;
      if (requestedInputs.current !== null && requestedInputs.current !== startedInputs) return;
      const turnedOff = only ? [] : RENDERED_KINDS.filter((kind) =>
        !using.parts[kind] && (kind === "drums" || kind === "bass" || partKeys[kind]?.generated !== undefined));
      // The drummer's count and the vamps' exit bars travel with their part. Nothing is passed for a song that has none.
      const withExtras = prepared.extras;
      const applied = useSong
        .getState()
        .applyGeneratedParts(
          { drums, bass, ...(keys ? { keys } : {}), ...(synth ? { synth } : {}), ...(Object.keys(withExtras).length > 0 ? { extras: withExtras } : {}) },
          { playing: playingNow.current, remove: turnedOff },
        );
      if (applied.length === 0) {
        if (current.libraryId) await useSongLibrary.getState().saveBeforePlayback(true);
        if (!active.current || useSong.getState().source !== current || requestedInputs.current !== startedInputs) return;
        succeeded = true;
        appliedInputs.current = startedInputs;
        // A part that was just generated plays at once when it was on its original, so the user hears what they made. A part turned off
        // with its generated track gone goes back to its original.
        const patch: Partial<PartChoices> = {};
        for (const kind of turnedOff) patch[kind] = "original";
        const switched = RENDERED_KINDS.filter((kind) => using.parts[kind] && result[kind] && (partChoices[kind] ?? "original") === "original");
        for (const kind of switched) patch[kind] = "generated";
        if (Object.keys(patch).length) onPartChoice(patch);
        if (switched.length) notes.push(info(`Now playing the generated ${switched.join(" and ")}. Switch back under What plays.`));
      }
      setNotices([...notes, ...applied]);
      setDone(applied.length === 0);
      // Each generated part's first note is kept, so a rendered file can be lined up with it. A part that was replaced or removed is no
      // longer rendered, unless the generation was refused.
      const latest = settingsRef.current;
      commitBand(regeneratedSettings(latest, using, prepared, turnedOff, applied.length === 0));
      if (applied.length === 0) {
        const bandNotes = updatedBandNotes(savedNotes, result.notes, using.parts, latest.parts, using.engine, using.seed, result.learnedDrums, result.detectedStops);
        setSavedNotes(bandNotes);
        writeStoredBand(songKey, { bandNotes });
        setOutOfDate(false);
        writeStoredBand(songKey, { bandOutOfDate: false, bandTempoChanged: false });
        setRhythmGeneration(
          result.notes.drums.length
            ? {
                snapshot: {
                  name: current.name,
                  duration: songEnd,
                  grid: structuredClone(request.grid),
                  notes: structuredClone(result.notes.drums),
                  sections: structuredClone(sections),
                  plans: structuredClone(request.plans),
                },
                source: current,
                stems: { ...selectWholeSongStems(useSong.getState()) },
                inputs: generationInputs(requested),
              }
            : null,
        );
      }
    });
    return succeeded;
  };

  // Options can change in the song editor or an analysis while the Band dialog is closed.
  useEffect(() => {
    const latest = readStoredBand(songKey);
    if (JSON.stringify(latest.settings) !== JSON.stringify(settingsRef.current)) {
      settingsRef.current = latest.settings;
      setSettings(latest.settings);
    }
    if (JSON.stringify(latest.grid) !== JSON.stringify(grid)) setGrid(latest.grid);
    setOutOfDate(latest.outOfDate);
    // A background set upgrade has already rendered these inputs. Adopt its notes without starting a second render.
    if (latest.notes && JSON.stringify(latest.notes) !== JSON.stringify(savedNotes)) {
      setSavedNotes(latest.notes);
      if (!latest.outOfDate) {
        appliedInputs.current = generationInputs(latest.settings);
      }
    }
  }, [songKey, settingsVersion]);
  const fixedGrid = () => {
    const next = fixedBeatGrid(bpm, firstBeat, beats, songEnd);
    return grid?.meter ? setGridMeter(next, grid.meter) : next;
  };
  useEffect(() => {
    const previous = musicalTempo.current;
    musicalTempo.current = { bpm, firstBeat, beats };
    // Opening a saved song is not a tempo edit. A drummer grid can intentionally differ from the metronome.
    if (previous.bpm === bpm && previous.firstBeat === firstBeat && previous.beats === beats) return;
    // An analysis saves the grid it tracked together with the tempo it read from that grid. Keep that grid, which follows the song's own
    // timing, instead of replacing it with an even one.
    const latest = readStoredBand(songKey).grid;
    const tracked = latest ? tempoFromGrid(latest) : null;
    if (latest && tracked && Math.abs(tracked.bpm - bpm) < 0.05 && Math.abs(tracked.firstBeat - firstBeat) < 0.01) {
      if (JSON.stringify(latest) !== JSON.stringify(grid)) setGrid(latest);
      return;
    }
    if (source && grid && bpm > 0) applyGrid(fixedGrid());
  }, [bpm, firstBeat, beats, source, songEnd, typedTempo]);
  const musicalInputs = generationInputs(settings);
  if (appliedInputs.current === null) appliedInputs.current = musicalInputs;
  requestedInputs.current = musicalInputs;
  const refreshNow = useRef<() => Promise<void>>(async () => {});
  refreshNow.current = async () => {
    if (automaticPromise.current) return automaticPromise.current;
    if (!source || !generated || appliedInputs.current === musicalInputs) return;
    if (playingNow.current) throw new Error("Generated parts are waiting to update when playback stops.");
    if (busy || libraryBusy || styleAuditioning) throw new Error("The band parts are still updating. Wait for the update to finish.");
    const kinds = RENDERED_KINDS.filter((kind) => settings.parts[kind] && !settings.rendered[kind]);
    if (!kinds.length) {
      if (!RENDERED_KINDS.some((kind) => settings.parts[kind])) {
        const notices = useSong.getState().removeGeneratedParts({ playing: false });
        if (notices.length) throw new Error(notices.join(" "));
        onPartChoice(ORIGINAL_PARTS);
        appliedInputs.current = musicalInputs;
        setOutOfDate(false);
        writeStoredBand(songKey, { bandOutOfDate: false });
      }
      return; // Imported rendered parts belong to the performer and are never replaced automatically.
    }
    const run = (async () => {
      // An automatic update never swaps good audio for a clean part: with a tone file missing it stops and says so.
      const blocked = await automaticUpdateBlock(settings, host.tones);
      if (blocked) {
        // A missing tone must never stop playback: the parts already there are kept and play, and the notice says why they were not updated.
        // The automatic effect does not try again for these inputs.
        failedInputs.current = musicalInputs;
        setNotices([blocked]);
        return;
      }
      const protectsRendered = RENDERED_KINDS.some((kind) => settings.parts[kind] && settings.rendered[kind]);
      const ok = protectsRendered ? await generate(settings, kinds[0]) : await generate(settings);
      if (!ok) throw new Error("Automatic band update could not finish. Open Drums & bass to try again.");
    })();
    automaticPromise.current = run;
    try {
      await run;
    } finally {
      automaticPromise.current = null;
    }
  };
  useEffect(() => registerBandRefresh(songKey, () => refreshNow.current()), [songKey]);
  useEffect(() => {
    if (styleAuditioning || audioPlaying || libraryBusy || busy || !generated || failedInputs.current === musicalInputs || appliedInputs.current === musicalInputs) return;
    const timer = setTimeout(() => {
      void refreshNow.current().catch((error) => {
        failedInputs.current = musicalInputs;
        setNotices([`${String(error.message ?? error)} Play will use the existing parts.`]);
      });
    }, 400);
    return () => clearTimeout(timer);
  }, [musicalInputs, styleAuditioning, audioPlaying, libraryBusy, busy, generated]);

  /** Generate replaces a part that is the performer's rendered audio, so it asks first. */
  const generateOrAsk = async (next: BandSettings) => {
    const replacing = RENDERED_KINDS.filter((kind) => next.parts[kind] && settingsRef.current.rendered[kind]);
    const go = () => {
      if (replacing.length) setConfirmReplace({ kinds: replacing, run: () => void generate(next) });
      else void generate(next);
    };
    // Only an explicit Generate may fall back to a clean part, and it asks first.
    if (!TONE_PARTS.some((part) => partToneOf(next, part).kind === "chain")) return go();
    const question = cleanFallbackQuestion(await missingToneFiles(next, host.tones));
    if (question) setConfirmClean({ question, run: go });
    else go();
  };

  /** Puts a rendered file in place of a part's generated audio, or offers the line-up first when the file's first hit is off the first note. */
  const applyRendered = (kind: RenderedKind, name: string, audio: PcmAudio, notices: BandNotice[]) => {
    const parts = { [kind]: audio };
    const applied = useSong.getState().applyGeneratedParts(parts, { playing: playingNow.current });
    setPendingRendered(null);
    if (applied.length) return setNotices([...notices, ...applied]);
    const latest = settingsRef.current;
    commitBand({ ...latest, rendered: { ...latest.rendered, [kind]: { name, importedAt: new Date().toISOString() } } });
    const rendering = [...notices];
    // A part that was on its original plays its rendered audio at once, as a generated part does, so the performer hears what they brought in.
    if ((partChoices[kind] ?? "original") === "original") {
      const patch: Partial<PartChoices> = { [kind]: "generated" };
      onPartChoice(patch);
      rendering.push(info(`Now playing your rendered ${kind}. Switch back under What plays.`));
    }
    setNotices(rendering);
  };

  /** Reads a file the performer picked as the part's rendered audio: checks its length, then applies it or offers the line-up. */
  const importRendered = async (kind: RenderedKind, file: File) => {
    const current = useSong.getState().source;
    if (!current) return setNotices(["Load a song before using a rendered part."]);
    if (playingNow.current) return setNotices([PLAYING_TEXT]);
    setNotices([]);
    setWork(`Reading ${file.name}…`);
    try {
      const decoded = await decodeAudioFile(file, MAX_IMPORT_SECONDS);
      const frames = pcmMemoryShape(current.audio).frames;
      const check = checkRenderedLength(file.name, decoded.channels[0].length / decoded.sampleRate, frames / current.audio.sampleRate);
      if (!check.accepted) return setNotices([check.notice ?? `${file.name} was not used.`]);
      const notices: BandNotice[] = check.notice ? [asNotice(check.notice)] : [];
      const firstNote = settingsRef.current.firstNote[kind] ?? null;
      const line = lineUpOffer(firstOnsetSeconds(decoded), firstNote);
      if (line?.offer) {
        // The line-up row says what the gap is, so the notice list keeps only the length note.
        setPendingRendered({ kind, name: file.name, decoded, line, notices });
        return setNotices(notices);
      }
      if (line) notices.push(info(line.text));
      else notices.push(info("No generated part to line up with, so the file is used as it is."));
      applyRendered(kind, file.name, fitToLength(decoded, frames), notices);
    } catch (error) {
      setNotices([error instanceof Error ? error.message : String(error)]);
    } finally {
      setWork(null);
    }
  };

  /** Back to generated renders the part again with the current settings: the generated audio is not kept, so this is Generate for it alone. */
  const backToGenerated = (kind: RenderedKind) => void generate(settingsRef.current, kind);

  /** A song saved with the earlier band patterns moves to the newest ones, and generates again with them, so the replace and tone questions still apply. */
  const updateEngine = () => {
    const next = { ...settingsRef.current, engine: CURRENT_ENGINE, bassSampleVersion: 2 as const };
    save(next);
    void generateOrAsk(next);
  };

  const tryAnother = () => {
    const next = { ...settings, seed: newSeed() };
    save(next);
    void generateOrAsk(next);
  };

  /**
   * Renders `bars` bars from `from` with the band `using`, which is the saved settings or a choice not saved yet, and plays them. Nothing is
   * saved by a preview.
   */
  const playPreview = (audio: PcmAudio, label: string) => {
    stopPreview.current = playOnce(audio, () => {
      stopPreview.current = null;
      setPreviewing(null);
    });
    setPreviewing(label);
  };

  const previewWith = async (from: number, bars: number, using: BandSettings, label: string, end?: number) => {
    const current = useSong.getState().source;
    if (!current) return setNotices(["Load a song before previewing."]);
    if (!grid) return setNotices(["Find the beat first, so the preview has a grid to follow."]);
    if (!RENDERED_KINDS.some((kind) => using.parts[kind])) return setNotices(["Turn on a band part to preview it."]);
    setNotices([]);
    setWork("Rendering the preview…");
    await attempt("Rendering the preview was cancelled.", async () => {
      const request = bandRequest({
        grid,
        cues,
        chords,
        sections,
        settings: using,
        songEnd,
        trimEnd: savedTrimEnd(),
        lengthFrames: pcmMemoryShape(current.audio).frames,
        sampleUrls: bandSampleUrls(),
        follow: followFor(using, selectWholeSongStems(useSong.getState()), current.audio),
        mix: current.audio,
        originals: levelStems(selectWholeSongStems(useSong.getState())),
        bassLine,
        hints: sectionHints,
        ...keysFromOptions(readOptions<Record<string, unknown>>(songKey, {}), libraryKey),
      });
      const rendering: BandJob = renderPreview(request, from, bars);
      const controller = new AbortController();
      job.current = { cancel: () => { controller.abort(); rendering.cancel(); } };
      const result = await rendering.done;
      // The preview hears the bass tone too, so it matches what Generate would save.
      let bass = result.bass;
      let drums = result.drums;
      let keys = result.keys;
      const toneNotices: string[] = [];
      if (drums && using.drumTone.kind === "chain") {
        setWork(DRUM_TONE_TEXT);
        const toned = await applyPartTone(drums, using.drumTone, host.tones, renderPartChain, "drums");
        drums = toned.audio;
        if (toned.notice) toneNotices.push(toned.notice);
      }
      if (bass && using.bassTone.kind !== "clean") {
        setWork(BASS_TONE_TEXT);
        const toned = await applyPartTone(bass, using.bassTone, host.tones, renderPartChain, "bass");
        bass = toned.audio;
        if (toned.notice) toneNotices.push(toned.notice);
      }
      if (keys && using.keysTone?.kind === "chain") {
        setWork("Rendering the keys tone…");
        const toned = await applyPartTone(keys, using.keysTone, host.tones, renderPartChain, "keys");
        keys = toned.audio;
        if (toned.notice) toneNotices.push(toned.notice);
      }
      controller.signal.throwIfAborted();
      if (!active.current || playingNow.current || useSong.getState().source !== current) return;
      if (toneNotices.length) setNotices(toneNotices);
      const parts = { ...result, drums, bass, keys };
      const mixed = end === undefined
        ? previewMix(current.audio, from, parts)
        : auditionMix(current.audio, from, end, originalPreviewParts, parts, 0);
      playPreview(mixed, label);
    });
  };

  // The rows as sections, so the preview length is measured the same way for a song without sections (its one row spans the song).
  const rowSections: Section[] = rows.map(({ plan, name }, index) => ({
    id: plan.sectionId ?? `row-${index}`,
    name,
    start: plan.start,
    end: plan.end,
    mode: "continue",
  }));
  const target = acrossTransition ? String(selected ?? 0) : previewAt ?? String(selected ?? 0);
  const targetRow = target === PLAYHEAD ? null : (rows[Number(target)] ?? rows[0] ?? null);
  const originalPreviewParts = { drums: stems?.drums, bass: stems?.bass, keys: stems?.piano };
  const savedPreviewParts = {
    drums: stems?.[partKeys.drums?.generated ?? ""],
    bass: stems?.[partKeys.bass?.generated ?? ""],
    keys: stems?.[partKeys.keys?.generated ?? ""],
    synth: stems?.[partKeys.synth?.generated ?? ""],
  };
  const stylePassages: StylePassage[] = grid ? rowSections.flatMap((section, i) => {
    const plan = rows[i].plan;
    const passage = (id: string, label: string, start: number): StylePassage => ({
      id, label, start, end: Math.min(songEnd, previewWindow(grid, start, 4).end),
      ...(plan.sectionId ? { sectionId: plan.sectionId, sectionName: section.name, locked: plan.locked } : {}),
    });
    return [
      passage(section.id, section.name, section.start),
      ...(i > 0 ? [passage(`into:${section.id}`, `Into ${section.name}`, transitionStart(grid, section.start))] : []),
    ].filter(({ start, end }) => end - start > 0.05);
  }) : [];
  const styleBaseMix = (passage: StylePassage, original: boolean) =>
    auditionMix(source!.audio, passage.start, passage.end, originalPreviewParts, original ? undefined : savedPreviewParts);

  const styleMatches = (passage: StylePassage, input: RhythmInput) => {
    if (!grid) return null;
    const guitar = stems?.guitar;
    if (input.kind === "guitar" && !guitar) return null;
    const accents = input.kind === "taps" ? input.accents : guitarAccents(sliceAudio(guitar!, passage), passage.start);
    const plan = rows.find((row) => row.plan.sectionId === passage.sectionId)?.plan;
    return matchRhythm(grid, passage, accents, plan?.energy ?? 3, plan?.busy ?? 3, settings.complexity, settings.engine);
  };

  const styleMix = async (passage: StylePassage, choices: AuditionStyles, signal: AbortSignal, sectionId?: string) => {
    const current = useSong.getState().source;
    if (!current || !grid) throw new Error("Find the song’s beat to audition styles.");
    const using = withAuditionStyles(settingsRef.current, choices, sectionId);
    const currentStems = selectWholeSongStems(useSong.getState());
    const input = {
      grid, cues, chords, sections, settings: using, songEnd, trimEnd: savedTrimEnd(),
      lengthFrames: pcmMemoryShape(current.audio).frames, sampleUrls: bandSampleUrls(),
      follow: followFor(using, currentStems, current.audio), mix: current.audio, originals: levelStems(currentStems),
      bassLine, hints: sectionHints, ...keysFromOptions(readOptions<Record<string, unknown>>(songKey, {}), libraryKey),
    };
    const cancelWith = async <T,>(job: { done: Promise<T>; cancel(): void }) => {
      const cancel = () => job.cancel();
      signal.addEventListener("abort", cancel, { once: true });
      try { return await job.done; }
      finally { signal.removeEventListener("abort", cancel); }
    };
    let request = bandRequest(input);
    if (choices.bass && !request.harmony.some(({ chord }) => chord)) {
      if (auditionChords.current?.source !== current) {
        const found = await cancelWith(startChordDetection({
          ...harmonyInput(harmonyOf(currentStems, current.audio)), bass: bassOf(currentStems), beats: grid.beats,
        }));
        auditionChords.current = { source: current, chords: found };
      }
      request = bandRequest({ ...input, chords: auditionChords.current.chords });
    }
    signal.throwIfAborted();
    const result = await cancelWith(renderStyleAudition({ ...request, parts: { drums: !!choices.drums, bass: !!choices.bass } }, passage.start, passage.end));
    const mixed: Partial<Record<"drums" | "bass" | "keys" | "synth", PcmAudio>> = {};
    const notices: string[] = [];
    for (const kind of RENDERED_KINDS) {
      const part = kind === "drums" || kind === "bass" ? result[kind] : undefined;
      if (part && (kind === "drums" || kind === "bass")) {
        signal.throwIfAborted();
        const toned = await applyPartTone(part, partToneOf(using, kind), host.tones, renderPartChain, kind);
        mixed[kind] = toned.audio;
        if (toned.notice) notices.push(toned.notice);
      } else if (savedPreviewParts[kind]) {
        mixed[kind] = sliceAudio(savedPreviewParts[kind]!, passage);
      }
    }
    signal.throwIfAborted();
    if (choices.bass && !request.harmony.some(({ chord }) => chord)) notices.push("No chords found for the bass in this song.");
    return { audio: auditionMix(current.audio, passage.start, passage.end, originalPreviewParts, mixed, 0), notice: notices.join(" ") || undefined };
  };

  const hasSavedPreview = Object.values(savedPreviewParts).some(Boolean);
  const version = previewVersion === "saved" && !hasSavedPreview ? "proposed" : previewVersion;
  const preview = async () => {
    if (!grid || !source) return;
    const index = targetRow ? rows.indexOf(targetRow) : -1;
    const length: PreviewLength = previewLength === "whole" ? "whole" : previewLength === "4" ? 4 : 8;
    let bars = index >= 0 ? sectionPreviewBars(grid, rowSections, index, length, songEnd) : length === "whole" ? PLAYHEAD_BARS : length;
    let from = index >= 0 ? rows[index].plan.start : getPosition();
    let where = index >= 0 ? rows[index].name : "playhead";
    if (acrossTransition) {
      const next = rows.find((row) => row.plan.start > from + 1e-6);
      if (!next) return setNotices(["Choose an earlier section to preview a transition."]);
      from = transitionStart(grid, next.plan.start);
      bars = 4;
      where = `into ${next.name}`;
    }
    const end = Math.min(songEnd, previewWindow(grid, from, bars).end);
    if (end <= from) return setNotices(["Move the playhead earlier to preview this song."]);
    const label = `${PREVIEW_VERSIONS[version]} · ${where}`;
    if (version === "proposed") return previewWith(from, bars, settings, label, end);
    setNotices([]);
    await attempt("Preview cancelled.", async () => {
      playPreview(auditionMix(source.audio, from, end, originalPreviewParts, version === "saved" ? savedPreviewParts : undefined), label);
    });
  };
  /** Plays about two bars around a bass note being edited, with the choice in place. The choice is not saved. */
  const listen = (from: number, overrides: BassOverride[]) => previewWith(from, 2, { ...settings, bassOverrides: overrides }, "Previewing the bass notes…");

  /**
   * Saves the last Generate's notes as a standard MIDI file named after the song. Drums are on channel 10 and bass on channel 1, the
   * channels a sequencer or a drum machine expects.
   */
  const exportMidi = async () => {
    if (!lastNotes || !grid) return;
    const title = (source?.name ?? "").replace(/\.[^.]+$/, "").replace(/[\\/:*?"<>|]/g, "-") || "Song";
    const bytes = encodeSmf(
      [
        { name: GENERATED_PART_NAMES.drums, channel: 9, notes: lastNotes.drums },
        { name: GENERATED_PART_NAMES.bass, channel: 0, notes: lastNotes.bass },
        ...(lastNotes.keys?.length ? [{ name: GENERATED_PART_NAMES.keys, channel: 1, notes: lastNotes.keys }] : []),
        ...(lastNotes.synth?.length ? [{ name: GENERATED_PART_NAMES.synth, channel: 2, notes: lastNotes.synth }] : []),
      ],
      grid,
    );
    try {
      await host.song.saveFiles([{ name: `${title} - band.mid`, bytes }], "Export band MIDI");
    } catch (error) {
      setNotices([error instanceof Error ? error.message : String(error)]);
    }
  };

  const removeParts = () => {
    setConfirmRemove(false);
    try {
      const refused = useSong.getState().removeGeneratedParts({ playing: playingNow.current });
      setNotices(refused);
      if (refused.length === 0) {
        setRhythmGeneration(null);
        setSavedNotes(null);
        writeStoredBand(songKey, { bandNotes: undefined });
        // The rendered audio went with the generated tracks.
        commitBand({ ...settingsRef.current, rendered: {} });
        onPartChoice(ORIGINAL_PARTS);
      }
    } catch (error) {
      setNotices([error instanceof Error ? error.message : String(error)]);
    }
  };

  const usesFixed = () => {
    const current = useSong.getState().source;
    if (!current) return setNotices(["Load a song before using a fixed tempo."]);
    setNotices([]);
    applyGrid(fixedGrid());
  };

  const setTo = () => {
    if (!grid?.steady) return;
    const tempo = Math.round(grid.steady.bpm * 100) / 100;
    if (tempo < 30 || tempo > 300) return setNotices(["The tempo is outside the metronome's range of 30 to 300 BPM."]);
    onMetronome(tempo, Math.round(Math.max(0, grid.steady.firstBeat) * 1000) / 1000);
    setNotices([info("The metronome now runs at this tempo.")]);
  };

  // Play from the start is offered in Preview's place for five seconds after a Generate.
  const [offerPlay, setOfferPlay] = useState(false);
  useEffect(() => {
    if (!done) return setOfferPlay(false);
    setOfferPlay(true);
    const timer = setTimeout(() => setOfferPlay(false), PLAY_OFFER_MS);
    return () => clearTimeout(timer);
  }, [done]);
  const playFrom =
    offerPlay && onPlayFrom
      ? {
          label: selected !== null ? `Play from ${rows[selected].name}` : "Play from the start",
          run: () => {
            show(false);
            onPlayFrom(selected !== null ? rows[selected].plan.start : 0);
          },
        }
      : null;
  const cancelWork = () => {
    failedInputs.current = musicalInputs;
    job.current?.cancel();
  };
  const padRow = shownRow;
  const padKey = padRow?.plan.sectionId ?? WHOLE_SONG_ID;
  const automaticLevels = useMemo(() => {
    if (!padRow) return null;
    const { busy: _, loud: _loud, locked: _locked, lock: _lock, ...original } = settings.sections[padKey] ?? {};
    return planSections(sections, songEnd, { ...settings, sections: { ...settings.sections, [padKey]: original } }, sectionHints)
      .find((plan) => plan.sectionId === padRow.plan.sectionId) ?? null;
  }, [padKey, padRow, sections, songEnd, settings, sectionHints]);
  const applyPad = (levels: SectionLevels | null, listen: boolean) => {
    if (!padRow) return;
    editSection(padRow.plan.sectionId, levels ?? { busy: undefined, loud: undefined }, (next) => {
      if (!listen || !grid) return;
      const index = rows.indexOf(padRow);
      const forPreview = rows.map(({ plan, name }) => ({ id: plan.sectionId ?? WHOLE_SONG_ID, name, start: plan.start, end: plan.end, mode: "continue" as const }));
      const bars = sectionPreviewBars(grid, forPreview, index, "whole", songEnd);
      void previewWith(padRow.plan.start, bars, next, `Previewing ${padRow.name}…`);
    });
  };

  const chordEvidence = (id: string) => id === "" ? harmony.some((entry) => entry.chord) : rows.some(({ plan }) =>
    plan.sectionId === id && harmony.some((entry) => entry.chord && entry.time >= plan.start && entry.time < plan.end));
  const missingKeys = missing?.keys === "absent" ? chordEvidence("") :
    missing?.keys === "partial" && (missing.absentSections.keys ?? []).some(chordEvidence);
  const addMissingKeys = () => {
    const absent = new Set(missing?.absentSections.keys ?? []);
    const overrides = { ...settings.sections };
    if (missing?.keys === "partial") for (const { plan } of rows) {
      if (plan.sectionId !== null && !absent.has(plan.sectionId)) {
        overrides[plan.sectionId] = { ...overrides[plan.sectionId], keysPart: overrides[plan.sectionId]?.keysPart ?? "rest" };
      }
    }
    change({ parts: { ...settings.parts, keys: true }, sections: overrides });
  };
  const partLine = (kind: PartKind) => presenceLine(kind, missing?.[kind] ?? "unknown", missing?.absentSections[kind] ?? [], sections);

  return (
    <DialogContent
      className="flex h-[calc(100dvh-2rem)] w-[min(1200px,calc(100vw-2rem))] min-w-0 flex-col gap-1.5 overflow-hidden px-4 pb-2.5 pt-4 sm:max-w-none"
      onCloseAutoFocus={(event) => {
        // The panel is opened from the store, not from a trigger, so Radix has nothing to return focus to: give it back to the entry button.
        const entry = document.getElementById(BAND_ENTRY_ID);
        if (entry) {
          event.preventDefault();
          entry.focus();
        }
      }}
    >
      <DialogHeader>
        <div className="flex flex-wrap items-center gap-2">
          <DialogTitle>Band</DialogTitle>
          <DropdownMenu>
            <DropdownMenuTrigger asChild><Button type="button" size="sm" variant="outline" disabled={blocked}>Preset</Button></DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              {(Object.entries(BAND_PRESETS) as [BandPresetId, (typeof BAND_PRESETS)[BandPresetId]][]).map(([id, preset]) => (
                <DropdownMenuItem key={id} onSelect={() => setPreset(id)}>{preset.name}</DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
          {undoBandEdit && <Button type="button" size="sm" variant="ghost" disabled={blocked} onClick={undoBandEdit.run}>{undoBandEdit.label}</Button>}
        </div>
        <DialogDescription>
          Generated parts update automatically after musical changes while playback is stopped. Generate also makes new parts on demand.
        </DialogDescription>
      </DialogHeader>
      <section aria-label="Band status" className="flex flex-wrap gap-x-4 gap-y-0.5 text-sm">
        {ownParts(missing) && <p>{ownParts(missing)}</p>}
        {(["drums", "bass"] as const).map((kind) => missing?.[kind] !== "present" && <p key={kind}>{partLine(kind)}</p>)}
        {missingKeys && !settings.parts.keys && <Button type="button" size="sm" variant="outline" disabled={blocked} onClick={addMissingKeys}>Add keys</Button>}
        <p className="text-silkscreen-3">{generated ? ((partKeys.keys?.generated || partKeys.synth?.generated) ? "Generated band tracks are in the mixer." : "Generated drum and bass tracks are in the mixer.") : "No generated parts yet."}</p>
        {settings.engine < CURRENT_ENGINE && (
          <p className="flex items-center gap-2">
            This song uses the earlier band patterns.
            <Button type="button" size="sm" variant="outline" disabled={blocked} onClick={updateEngine}>
              Update…
            </Button>
          </p>
        )}
        {grid?.meter === "6/8" && <p>6/8 · two dotted-quarter pulses per bar</p>}
        {generated && outOfDate && <p className="text-led-warn">{audioPlaying ? "Parts out of date. Updating when playback stops." : "Parts out of date. Generate to refresh them."}</p>}
      </section>
      {!grid && tab !== "timing" && (
        <div className="flex items-center gap-3 rounded border border-seam p-2">
          <p>Find the song's beat before generating or previewing.</p>
          <Button size="sm" variant="outline" disabled={blocked} onClick={() => { setTab("timing"); void findBeat(); }}>Set up the beat grid</Button>
        </div>
      )}
      <Tabs value={tab} onValueChange={(value) => isBandTab(value) && setTab(value)} className="min-h-0 flex-1 gap-2">
        <TabsList aria-label="Band sections">
          {BAND_TABS.map((id) => (
            <TabsTrigger key={id} value={id}>
              {BAND_TAB_LABELS[id]}
            </TabsTrigger>
          ))}
        </TabsList>
        {/* Every tab stays mounted and is hidden with CSS, so nothing typed or chosen in one is lost when the performer switches. */}
        <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-5 overflow-y-auto text-sm">
          <TabsContent forceMount value="parts" className="min-w-0 data-[state=inactive]:hidden">
            <BandTabParts
              rows={rows}
              disabled={blocked}
              selected={selected}
              onSelect={(index) => {
                setSelected(index);
                if (index !== null) setPreviewAt(null);
              }}
              onChange={changeRow}
              onCopyToSameKind={copyToSameKind}
              onReset={resetRow}
              onLock={toggleSectionLock}
              canLock={!!savedNotes && !outOfDate}
              defaultOctaveJumps={settings.octaveJumps}
              beatsPerBar={grid?.beatsPerBar}
              drumPhrases={settings.engine >= 3}
              hasOriginalDrums={hasOriginalDrums}
            />
          </TabsContent>
          <TabsContent forceMount value="feel" className="min-w-0 data-[state=inactive]:hidden">
            <BandTabFeel
              settings={settings}
              hasOriginalDrums={hasOriginalDrums}
              basicDrums={basicDrums}
              followSources={followSources}
              onChange={change}
              onStyle={changeStyle}
              beatsPerBar={grid?.beatsPerBar}
              songSeconds={songEnd}
              keptAudio={keptOriginals(stems, source?.audio)}
              sections={rows.flatMap((row) => (row.plan.sectionId === null ? [] : [{ id: row.plan.sectionId, name: row.name }]))}
            />
          </TabsContent>
          <TabsContent forceMount value="styles" className="min-w-0 data-[state=inactive]:hidden">
            <BandTabStyles
              active={dialogOpen && tab === "styles"}
              blocked={blocked || !grid}
              beatsPerBar={grid?.beatsPerBar}
              passages={stylePassages}
              initialPassage={shownRow?.plan.sectionId ?? undefined}
              hasGuitar={!!stems?.guitar}
              match={styleMatches}
              baseMix={styleBaseMix}
              render={styleMix}
              onPlaying={(on) => {
                if (on) stopPreview.current?.();
                setStyleAuditioning(on);
              }}
              onApply={(choices, sectionId) => {
                if (choices.drums && !sectionId) defaultDrumPattern.current = false;
                const previous = settingsRef.current;
                const next = withAuditionStyles(previous, choices, sectionId);
                if (next === previous) return;
                save(next);
                setUndoBandEdit({ label: "Undo style change", run: () => save(previous) });
              }}
            />
          </TabsContent>
          <TabsContent forceMount value="sound" className="min-w-0 data-[state=inactive]:hidden">
            <BandTabSound
              settings={settings}
              onChange={change}
              hasSong={source !== null}
              partChoices={partChoices}
              partKeys={partKeys}
              generatedNotes={{ drums: generatedLabel(settings, "drums"), bass: generatedLabel(settings, "bass"), keys: generatedLabel(settings, "keys") }}
              onPartChoice={onPartChoice}
              pedalCues={pedalCues}
              onOpenMidi={onOpenMidi}
              busy={busy}
              blocked={blocked}
              pendingLineUp={(kind) =>
                source && pendingLineUp(pendingRendered, kind, () => setPendingRendered(null), applyRendered, pcmMemoryShape(source.audio).frames)
              }
              onFile={(kind, file) => void importRendered(kind, file)}
              onBack={(kind) => void backToGenerated(kind)}
              songSeconds={songEnd}
            />
          </TabsContent>
          <TabsContent forceMount value="notes" className="min-w-0 data-[state=inactive]:hidden">
            <BandTabNotes
              grid={grid}
              harmony={harmony}
              partView={{
                notes: savedNotes,
                grid,
                harmony,
                sections: rows.map(({ plan, name }) => ({ name, start: plan.start, end: plan.end, lifted: plan.lifted, locked: plan.locked })),
                selected: Math.min(selected ?? 0, Math.max(0, rows.length - 1)),
                onSelect: (index) => {
                  setSelected(index);
                  setPreviewAt(null);
                },
                onPlayFrom: onPlayFrom
                  ? (seconds) => {
                      show(false);
                      onPlayFrom(seconds);
                    }
                  : undefined,
                getPosition,
                playing: audioPlaying,
                marks: settings.marks,
                onMarks: (marks) => change({ marks }),
                disabled: blocked,
                sectionPad: padRow && automaticLevels ? {
                  value: padRow.plan, automatic: automaticLevels,
                  overridden: padRow.override.busy !== undefined || padRow.override.loud !== undefined,
                  onChange: applyPad,
                } : undefined,
                sectionLock: padRow ? { locked: !!padRow.plan.locked, canLock: !!savedNotes && !outOfDate, toggle: () => toggleSectionLock(padRow.plan.sectionId) } : undefined,
                sectionSeed: shownRow && {
                  kept: shownRow.override.seed !== undefined,
                  onTryAnother: () => changeRow(shownRow.plan.sectionId, { seed: newSeed() }),
                  onKeep: (keep) => changeRow(shownRow.plan.sectionId, { seed: keep ? settings.seed : undefined }),
                },
              }}
              blocked={blocked}
              busy={false}
              work={null}
              onGrid={applyGrid}
              onFind={() => void findBeat()}
              onCancel={cancelWork}
              onFixed={usesFixed}
              onSetTempo={setTo}
              bassNotes={{
                overrides: settings.bassOverrides,
                bassFrom: settings.bassFrom,
                styleBassAt: (time) => plans.some((plan) => plan.styleBass && time >= plan.start && time < plan.end),
                bassLine,
                sections,
                songEnd,
                disabled: blocked,
                onChange: (next) => change({ bassOverrides: next }),
                onListen: (from, next) => void listen(from, next),
              }}
            />
          </TabsContent>
          <TabsContent forceMount value="timing" className="min-w-0 data-[state=inactive]:hidden">
            <BandTabTiming
              grid={grid}
              harmony={harmony}
              blocked={blocked}
              busy={busy && finding}
              work={finding ? work : null}
              onGrid={applyGrid}
              onFind={() => void findBeat()}
              onCancel={cancelWork}
              onFixed={usesFixed}
              onSetTempo={setTo}
              myTempo={typedTempo ? { bpm, use: useMyTempo, onUse: setUseMyTempo } : undefined}
            />
          </TabsContent>
        </div>
      </Tabs>

      <BandFooter
        noSong={source === null}
        playing={playing}
        work={work}
        checkingDrumPattern={checkingDrumPattern}
        finding={finding}
        previewing={previewing}
        done={done}
        playFrom={playFrom}
        notices={notices}
        blocked={blocked || styleAuditioning}
        hasGrid={grid !== null}
        hasGeneratedParts={generated}
        canExportMidi={lastNotes !== null}
        rhythm={{
          enabled: rhythmFresh,
          title: rhythmFresh ? "Choose six drum passages and export them for RC-10R Rhythm Converter" : "Generate drums with the current song settings first",
        }}
        previewLength={previewLength}
        fromPlayhead={target === PLAYHEAD}
        acrossTransition={acrossTransition}
        previewVersion={version}
        hasSavedPreview={hasSavedPreview}
        onAcrossTransition={setAcrossTransition}
        onPreviewVersion={setPreviewVersion}
        onPreviewLength={setPreviewLength}
        onFromPlayhead={(on) => setPreviewAt(on ? PLAYHEAD : null)}
        onCancel={cancelWork}
        onGenerate={() => void generateOrAsk(settings)}
        onTryAnother={tryAnother}
        onPreview={() => void preview()}
        onStopPreview={() => stopPreview.current?.()}
        onRemove={() => setConfirmRemove(true)}
        onExportMidi={() => void exportMidi()}
        onExportRhythm={() => setRhythmOpen(true)}
      />

      {rhythmOpen && rhythmGeneration && (
        <RhythmExportDialog snapshot={rhythmGeneration.snapshot} songKey={songKey} disabled={blocked || !rhythmFresh} onClose={() => setRhythmOpen(false)} />
      )}

      <AlertDialog open={confirmClean !== null} onOpenChange={(open) => !open && setConfirmClean(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{confirmClean?.question}</AlertDialogTitle>
            <AlertDialogDescription>
              A tone file is missing on this computer, so the part is rendered without its tone. Download the file or switch the tone to Clean to avoid this.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep what I have</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                const run = confirmClean?.run;
                setConfirmClean(null);
                run?.();
              }}
            >
              Generate clean
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={confirmReplace !== null} onOpenChange={(open) => !open && setConfirmReplace(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{replaceTitle(confirmReplace?.kinds ?? [])}</AlertDialogTitle>
            <AlertDialogDescription>The rendered audio in the song is replaced. Your file is not changed, and you can use it again.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep my rendered part</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                const run = confirmReplace?.run;
                setConfirmReplace(null);
                run?.();
              }}
            >
              Replace
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={confirmUnlock !== null} onOpenChange={(open) => !open && setConfirmUnlock(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Unlock {confirmUnlock?.name}?</AlertDialogTitle>
            <AlertDialogDescription>Future generation will use the current band settings for this section.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep locked</AlertDialogCancel>
            <AlertDialogAction onClick={() => { confirmUnlock?.run(); setConfirmUnlock(null); }}>Unlock section</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog open={confirmRemove} onOpenChange={setConfirmRemove}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove the generated parts?</AlertDialogTitle>
            <AlertDialogDescription>The generated drum and bass tracks are removed from the song. Your own tracks are kept.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep them</AlertDialogCancel>
            <AlertDialogAction onClick={removeParts}>Remove</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </DialogContent>
  );
}
