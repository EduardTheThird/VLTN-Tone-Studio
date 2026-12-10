// The Band panel's edits to the band settings: saving them, section edits and locks, presets, and the beat grid.
import { applyBandPreset, BAND_PRESETS, type BandPresetId } from "@/song/band/presets";
import { copySectionChoices, lockSection } from "@/song/band/section-lock";
import { sectionKind, WHOLE_SONG_ID, type BandSettings, type SectionOverride } from "@/song/band/arrangement";
import type { BeatGrid } from "@/song/band/beat-grid";
import { findStyle, type StyleId } from "@/song/band/styles";
import { writeStoredBand } from "@/song/band/stored";
import { fromStoredNotes } from "@/song/band/stored-notes";
import type { BandState } from "./use-band-state";

export function useBandEdits(band: BandState) {
  const {
    songKey,
    defaultDrumPattern,
    settings,
    setSettings,
    settingsRef,
    setGrid,
    appliedInputs,
    outOfDate,
    setOutOfDate,
    setNotices,
    setWork,
    setDone,
    setFinding,
    setUndoBandEdit,
    setConfirmUnlock,
    savedNotes,
    lastNotes,
    job,
    generationInputs,
    rows,
  } = band;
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
    const targets = rows.filter((row) => row.plan.sectionId !== null && row.plan.sectionId !== sectionId && sectionKind(row.name) === sectionKind(source.name));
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
  return { save, commitBand, change, changeStyle, editSection, changeRow, resetRow, copyToSameKind, setPreset, toggleSectionLock, applyGrid, attempt };
}

export type BandEdits = ReturnType<typeof useBandEdits>;
