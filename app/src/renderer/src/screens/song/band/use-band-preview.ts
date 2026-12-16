// The Band panel's previews: playing a passage with the band settings, and the style audition's passages and mixes.
import { pcmMemoryShape } from "@/song/audio/playback-pcm";
import { host } from "@/host";
import { selectWholeSongStems, useSong } from "@/song/store";
import { partToneOf, RENDERED_KINDS, type BandSettings } from "@/song/band/arrangement";
import { bandSampleUrls, renderPreview, renderStyleAudition, type BandJob } from "@/song/band/band-client";
import { bandRequest, followFor, keysFromOptions, levelStems, previewMix } from "@/song/band/request";
import { applyPartTone } from "@/song/band/part-tone";
import { renderPartChain } from "@/song/band/bass-chain";
import { bassOf, harmonyInput, harmonyOf } from "@/song/analysis/analysis-audio";
import { startChordDetection } from "@/song/band/chord-detect-client";
import { sliceAudio } from "@/song/range";
import { guitarAccents, matchRhythm } from "@/song/band/style-match";
import type { RhythmInput } from "../StyleRhythmFinder";
import { withAuditionStyles, type AuditionStyles } from "@/song/band/style-audition";
import { auditionMix, transitionStart } from "@/song/band/audition";
import { previewWindow, sectionPreviewBars, type PreviewLength } from "@/song/band/band-job";
import type { PcmAudio } from "@/song/types";
import type { Section } from "@/song/performance/sections";
import { readOptions } from "@/song/performance/settings";
import { BASS_TONE_TEXT, DRUM_TONE_TEXT, PLAYHEAD, PLAYHEAD_BARS, playOnce } from "../band-panel-helpers";
import { PREVIEW_VERSIONS } from "../BandFooter";
import type { StylePassage } from "../BandTabStyles";
import type { BandState } from "./use-band-state";
import type { BandEdits } from "./use-band-edits";
import type { BandGeneration } from "./use-band-generation";

export function useBandPreview(band: BandState & BandEdits & BandGeneration) {
  const {
    songKey,
    chords,
    sections,
    getPosition,
    bassLine,
    sectionHints,
    libraryKey,
    settings,
    settingsRef,
    grid,
    setNotices,
    setWork,
    selected,
    setPreviewing,
    auditionChords,
    previewAt,
    previewLength,
    previewVersion,
    acrossTransition,
    job,
    active,
    stopPreview,
    playingNow,
    source,
    stems,
    cues,
    songEnd,
    partKeys,
    rows,
    attempt,
    savedTrimEnd,
  } = band;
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
      job.current = {
        cancel: () => {
          controller.abort();
          rendering.cancel();
        },
      };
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
      const mixed = end === undefined ? previewMix(current.audio, from, parts) : auditionMix(current.audio, from, end, originalPreviewParts, parts, 0);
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
  const target = acrossTransition ? String(selected ?? 0) : (previewAt ?? String(selected ?? 0));
  const targetRow = target === PLAYHEAD ? null : (rows[Number(target)] ?? rows[0] ?? null);
  const originalPreviewParts = { drums: stems?.drums, bass: stems?.bass, keys: stems?.piano };
  const savedPreviewParts = {
    drums: stems?.[partKeys.drums?.generated ?? ""],
    bass: stems?.[partKeys.bass?.generated ?? ""],
    keys: stems?.[partKeys.keys?.generated ?? ""],
    synth: stems?.[partKeys.synth?.generated ?? ""],
  };
  const stylePassages: StylePassage[] = grid
    ? rowSections.flatMap((section, i) => {
        const plan = rows[i].plan;
        const passage = (id: string, label: string, start: number): StylePassage => ({
          id,
          label,
          start,
          end: Math.min(songEnd, previewWindow(grid, start, 4).end),
          ...(plan.sectionId ? { sectionId: plan.sectionId, sectionName: section.name, locked: plan.locked } : {}),
        });
        return [
          passage(section.id, section.name, section.start),
          ...(i > 0 ? [passage(`into:${section.id}`, `Into ${section.name}`, transitionStart(grid, section.start))] : []),
        ].filter(({ start, end }) => end - start > 0.05);
      })
    : [];
  const styleBaseMix = (passage: StylePassage, original: boolean) =>
    auditionMix(source!.audio, passage.start, passage.end, originalPreviewParts, original ? undefined : savedPreviewParts);

  const styleMatches = (passage: StylePassage, input: RhythmInput) => {
    if (!grid) return null;
    const guitar = stems?.guitar;
    if (input.kind === "guitar" && !guitar) return null;
    const accents = input.kind === "taps" ? input.accents : guitarAccents(sliceAudio(guitar!, passage), passage.start);
    const plan = rows.find((row) => row.plan.sectionId === passage.sectionId)?.plan;
    return matchRhythm(grid, passage, accents, plan?.energy ?? 3, plan?.busy ?? 3, settings.complexity, settings.engine, {
      reinterpret: input.reinterpret === true,
    });
  };

  const styleMix = async (passage: StylePassage, choices: AuditionStyles, signal: AbortSignal, sectionId?: string) => {
    const current = useSong.getState().source;
    if (!current || !grid) throw new Error("Find the song’s beat to audition styles.");
    const using = withAuditionStyles(settingsRef.current, choices, sectionId);
    const currentStems = selectWholeSongStems(useSong.getState());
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
      follow: followFor(using, currentStems, current.audio),
      mix: current.audio,
      originals: levelStems(currentStems),
      bassLine,
      hints: sectionHints,
      ...keysFromOptions(readOptions<Record<string, unknown>>(songKey, {}), libraryKey),
    };
    const cancelWith = async <T>(job: { done: Promise<T>; cancel(): void }) => {
      const cancel = () => job.cancel();
      signal.addEventListener("abort", cancel, { once: true });
      try {
        return await job.done;
      } finally {
        signal.removeEventListener("abort", cancel);
      }
    };
    let request = bandRequest(input);
    if (choices.bass && !request.harmony.some(({ chord }) => chord)) {
      if (auditionChords.current?.source !== current) {
        const found = await cancelWith(
          startChordDetection({
            ...harmonyInput(harmonyOf(currentStems, current.audio)),
            bass: bassOf(currentStems),
            beats: grid.beats,
          }),
        );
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
  return {
    playPreview,
    previewWith,
    rowSections,
    target,
    targetRow,
    originalPreviewParts,
    savedPreviewParts,
    stylePassages,
    styleBaseMix,
    styleMatches,
    styleMix,
    hasSavedPreview,
    version,
    preview,
  };
}

export type BandPreview = ReturnType<typeof useBandPreview>;
