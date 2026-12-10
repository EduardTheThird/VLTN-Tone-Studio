// The Band panel's remaining actions: export, remove, tempo, the play offer after a Generate, the section pad and the missing keys.
import type { SectionLevels } from "../BandSectionPad";
import { useEffect, useMemo, useState } from "react";
import { host } from "@/host";
import { useSong } from "@/song/store";
import { planSections, WHOLE_SONG_ID } from "@/song/band/arrangement";
import { GENERATED_PART_NAMES } from "@/song/band/generated-names";
import { encodeSmf } from "@/song/performance/smf";
import type { BassOverride } from "@/song/band/bass-overrides";
import { sectionPreviewBars } from "@/song/band/band-job";
import { writeStoredBand } from "@/song/band/stored";
import { ORIGINAL_PARTS } from "@/song/band/part-choice";
import { info, presenceLine, type PartKind } from "../band-status";
import { PLAY_OFFER_MS } from "../band-panel-helpers";
import type { BandState } from "./use-band-state";
import type { BandEdits } from "./use-band-edits";
import type { BandGeneration } from "./use-band-generation";
import type { BandPreview } from "./use-band-preview";

export function useBandActions(band: BandState & BandEdits & BandGeneration & BandPreview) {
  const {
    songKey,
    sections,
    onMetronome,
    onPlayFrom,
    onPartChoice,
    sectionHints,
    settings,
    settingsRef,
    grid,
    failedInputs,
    setNotices,
    selected,
    done,
    show,
    setConfirmRemove,
    setSavedNotes,
    lastNotes,
    setRhythmGeneration,
    job,
    playingNow,
    source,
    missing,
    songEnd,
    harmony,
    rows,
    shownRow,
    commitBand,
    change,
    editSection,
    applyGrid,
    fixedGrid,
    musicalInputs,
    previewWith,
  } = band;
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
    return (
      planSections(sections, songEnd, { ...settings, sections: { ...settings.sections, [padKey]: original } }, sectionHints).find(
        (plan) => plan.sectionId === padRow.plan.sectionId,
      ) ?? null
    );
  }, [padKey, padRow, sections, songEnd, settings, sectionHints]);
  const applyPad = (levels: SectionLevels | null, listen: boolean) => {
    if (!padRow) return;
    editSection(padRow.plan.sectionId, levels ?? { busy: undefined, loud: undefined }, (next) => {
      if (!listen || !grid) return;
      const index = rows.indexOf(padRow);
      const forPreview = rows.map(({ plan, name }) => ({
        id: plan.sectionId ?? WHOLE_SONG_ID,
        name,
        start: plan.start,
        end: plan.end,
        mode: "continue" as const,
      }));
      const bars = sectionPreviewBars(grid, forPreview, index, "whole", songEnd);
      void previewWith(padRow.plan.start, bars, next, `Previewing ${padRow.name}…`);
    });
  };

  const chordEvidence = (id: string) =>
    id === ""
      ? harmony.some((entry) => entry.chord)
      : rows.some(({ plan }) => plan.sectionId === id && harmony.some((entry) => entry.chord && entry.time >= plan.start && entry.time < plan.end));
  const missingKeys = missing?.keys === "absent" ? chordEvidence("") : missing?.keys === "partial" && (missing.absentSections.keys ?? []).some(chordEvidence);
  const addMissingKeys = () => {
    const absent = new Set(missing?.absentSections.keys ?? []);
    const overrides = { ...settings.sections };
    if (missing?.keys === "partial")
      for (const { plan } of rows) {
        if (plan.sectionId !== null && !absent.has(plan.sectionId)) {
          overrides[plan.sectionId] = { ...overrides[plan.sectionId], keysPart: overrides[plan.sectionId]?.keysPart ?? "rest" };
        }
      }
    change({ parts: { ...settings.parts, keys: true }, sections: overrides });
  };
  const partLine = (kind: PartKind) => presenceLine(kind, missing?.[kind] ?? "unknown", missing?.absentSections[kind] ?? [], sections);

  return {
    listen,
    exportMidi,
    removeParts,
    usesFixed,
    setTo,
    offerPlay,
    setOfferPlay,
    playFrom,
    cancelWork,
    padRow,
    padKey,
    automaticLevels,
    applyPad,
    chordEvidence,
    missingKeys,
    addMissingKeys,
    partLine,
  };
}

export type BandActions = ReturnType<typeof useBandActions>;
