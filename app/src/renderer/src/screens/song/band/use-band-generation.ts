// The Band panel's generation: finding the beat, detecting chords, generating and refreshing the parts, and rendered parts.
import { pcmMemoryShape } from "@/song/audio/playback-pcm";
import { regenerateSong, regeneratedSettings } from "@/song/band/regenerate";
import { useEffect, useRef } from "react";
import { host } from "@/host";
import { selectWholeSongStems, useSong } from "@/song/store";
import { partToneOf, TONE_PARTS, CURRENT_ENGINE, RENDERED_KINDS, type BandSettings, type RenderedKind } from "@/song/band/arrangement";
import { startBeatGrid, type BeatGridJob } from "@/song/band/beat-grid-client";
import { loadBeatModel } from "@/song/band/beat-model-files";
import { chordChangeTimesOf, fixedBeatGrid, setGridMeter } from "@/song/band/beat-grid";
import { bandSampleUrls } from "@/song/band/band-client";
import { beatSources, chartChordTimes, followFor, keysFromOptions, levelStems } from "@/song/band/request";
import { automaticUpdateBlock, cleanFallbackQuestion, missingToneFiles } from "@/song/band/tone-check";
import { storedShape } from "@/song/performance/song-shape";
import { bassOf, harmonyInput, harmonyOf } from "@/song/analysis/analysis-audio";
import { startChordDetection } from "@/song/band/chord-detect-client";
import type { PcmAudio } from "@/song/types";
import type { Chord } from "@/song/performance/chords";
import { readStoredBand, writeStoredBand } from "@/song/band/stored";
import { updatedBandNotes } from "@/song/band/stored-notes";
import { registerBandRefresh } from "@/song/band/refresh";
import { readOptions } from "@/song/performance/settings";
import { tempoFromGrid } from "@/song/performance/tempo-source";
import { useSongLibrary } from "@/song/library";
import { ORIGINAL_PARTS, type PartChoices } from "@/song/band/part-choice";
import { asNotice, info, type BandNotice } from "../band-status";
import { newSeed, PLAYING_TEXT } from "../band-panel-helpers";
import { decodeAudioFile } from "@/song/decode";
import { MAX_IMPORT_SECONDS } from "@/song/import/import-tracks";
import { checkRenderedLength, firstOnsetSeconds, fitToLength, lineUpOffer } from "@/song/band/rendered";
import type { BandState } from "./use-band-state";
import type { BandEdits } from "./use-band-edits";

export function useBandGeneration(band: BandState & BandEdits) {
  const {
    songKey,
    audioPlaying,
    chords,
    sections,
    beats,
    bpm,
    firstBeat,
    typedTempo,
    partChoices,
    onPartChoice,
    bassLine,
    sectionHints,
    libraryKey,
    useMyTempo,
    settings,
    setSettings,
    settingsRef,
    setPendingRendered,
    setConfirmClean,
    setConfirmReplace,
    grid,
    setGrid,
    settingsVersion,
    automaticPromise,
    appliedInputs,
    requestedInputs,
    failedInputs,
    musicalTempo,
    setOutOfDate,
    setNotices,
    setWork,
    styleAuditioning,
    setDone,
    setFinding,
    savedNotes,
    setSavedNotes,
    setLastNotes,
    setRhythmGeneration,
    job,
    active,
    playingNow,
    source,
    cues,
    songEnd,
    libraryBusy,
    busy,
    generationInputs,
    generated,
    partKeys,
    save,
    commitBand,
    applyGrid,
    attempt,
  } = band;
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
    const using: BandSettings = only
      ? {
          ...requested,
          parts: { drums: only === "drums", bass: only === "bass", ...(only === "keys" ? { keys: true } : {}), ...(only === "synth" ? { synth: true } : {}) },
        }
      : requested;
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
      const turnedOff = only
        ? []
        : RENDERED_KINDS.filter((kind) => !using.parts[kind] && (kind === "drums" || kind === "bass" || partKeys[kind]?.generated !== undefined));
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
        const bandNotes = updatedBandNotes(
          savedNotes,
          result.notes,
          using.parts,
          latest.parts,
          using.engine,
          using.seed,
          result.learnedDrums,
          result.detectedStops,
          result.sources,
        );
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
    if (
      styleAuditioning ||
      audioPlaying ||
      libraryBusy ||
      busy ||
      !generated ||
      failedInputs.current === musicalInputs ||
      appliedInputs.current === musicalInputs
    )
      return;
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

  return {
    findBeat,
    detectChords,
    savedTrimEnd,
    generate,
    fixedGrid,
    musicalInputs,
    refreshNow,
    generateOrAsk,
    applyRendered,
    importRendered,
    backToGenerated,
    updateEngine,
    tryAnother,
  };
}

export type BandGeneration = ReturnType<typeof useBandGeneration>;
