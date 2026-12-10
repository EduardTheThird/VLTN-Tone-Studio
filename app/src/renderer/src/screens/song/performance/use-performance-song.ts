// What the Performance screen reads from the stores and the open song's saved settings: the song, its saved options, its beat grid,
// the rig tempo plan and the preparation settings. Nothing here is edited on the screen; the editable values are in use-song-values.ts.
import { useMemo } from "react";
import { readRigTempo, rigTempoPlan } from "@/song/performance/rig-tempo";
import { clockSource, usableClockGrid } from "@/song/performance/beat-clock";
import { parseBeatGrid } from "@/song/band/beat-grid";
import { partSplitNote, selectWholeSongStems, useSong } from "@/song/store";
import { defaultMix, formatTime } from "@/song/stems/mix";
import type { TrackBuses } from "@/song/stems/player";
import type { StemName } from "@/song/types";
import { performanceKey, readOptions } from "@/song/performance/settings";
import { useSongSettingsRevision } from "@/song/performance/use-song-settings";
import { useSongLibrary } from "@/song/library";
import { useMidiConfiguration } from "@/song/performance/midi-configuration";
import { useBluetooth } from "@/bluetooth/connection";
import { usePedalLibrary } from "@/song/performance/pedal-library";
import { rhythmControlOverrides } from "@/song/performance/rhythm-automation";
import { preparationSettings, usePreparationDefaults } from "@/song/performance/start-preparation";
import type { PartChoices } from "@/song/band/part-choice";
import type { TrackInfo } from "@/song/tracks";

const NO_TRACKS: Record<string, TrackInfo> = {};

/** The open song and the store values the Performance screen reads, with the song's options as saved when it opened. */
export function usePerformanceSong() {
  const bluetooth = useBluetooth((s) => s.connection);
  const midiConfig = useMidiConfiguration();
  const source = useSong((s) => s.source),
    stems = useSong(selectWholeSongStems),
    tracks = useSong((s) => s.tracks) ?? NO_TRACKS,
    setTrackInfo = useSong((s) => s.setTrackInfo),
    missingParts = useSong((s) => s.missingParts);
  // A split of only part of the song is for Tone Match; Performance plays the whole song and says why the stems are missing.
  const partNote = partSplitNote(
    useSong((s) => s.lastSplit),
    formatTime,
  );
  const key = performanceKey(source);
  const settingsVersion = useSongSettingsRevision(key);
  const library = useSongLibrary();
  const queued = !!source?.libraryId && library.queue[library.position] === source.libraryId;
  const options = useMemo(
    () =>
      readOptions(key, {
        firstBeat: 0,
        beats: 4,
        shift: 0,
        capo: 0,
        clock: false,
        volume: 0.25,
        mix: defaultMix(),
        trackBuses: {} as TrackBuses,
        chordChoice: "" as StemName | "",
        lyricsLanguage: "auto",
        metronomeMode: "",
        countInBars: "",
        metronomeSound: "",
        countInSound: "",
        preRollBeats: "",
        startDelay: "",
        sections: [] as unknown[],
        timecodeOffset: "",
        beatsSource: "" as "" | "detected" | "manual",
        partChoice: undefined as PartChoices | undefined,
      }),
    [key],
  );
  const clockOptions = useMemo(() => readOptions<{ clockFollows?: unknown; beatGrid?: unknown }>(key, {}), [key, settingsVersion]);
  const gridJson = JSON.stringify(clockOptions.beatGrid ?? null);
  const grid = useMemo(() => parseBeatGrid(JSON.parse(gridJson)), [gridJson]);
  const clockFollows = clockSource(clockOptions.clockFollows, !!source && !source.libraryId);
  const clockHasBeats = usableClockGrid(grid);
  const clockGrid = clockFollows === "beats" && clockHasBeats ? grid : null;
  const pedalSettings = usePedalLibrary();
  const rhythmControls = rhythmControlOverrides(pedalSettings);
  const cueOptions = useMemo(() => readOptions<Record<string, unknown>>(key, {}), [key, settingsVersion]);
  const songRigTempo = readRigTempo(cueOptions.rigTempo);
  const rigTempo = useMemo(
    () => rigTempoPlan(readRigTempo(cueOptions.rigTempo), pedalSettings),
    [cueOptions.rigTempo, pedalSettings.owned, pedalSettings.channels, pedalSettings.tempoFollow],
  );
  const tempoOnStart = rigTempo?.gpTempo ?? midiConfig.tempoOnStart;
  const tempoChannel = rigTempo?.gpChannel ?? midiConfig.tempoChannel;
  const preparationDefaults = usePreparationDefaults((s) => s.settings);
  const beforeSong = useMemo(() => preparationSettings(cueOptions.preparation, preparationDefaults), [cueOptions.preparation, preparationDefaults]);
  const savedSong = library.index.songs.find((s) => s.id === source?.libraryId);
  return {
    bluetooth,
    midiConfig,
    source,
    stems,
    tracks,
    setTrackInfo,
    missingParts,
    partNote,
    key,
    settingsVersion,
    library,
    queued,
    options,
    grid,
    clockFollows,
    clockHasBeats,
    clockGrid,
    pedalSettings,
    rhythmControls,
    cueOptions,
    songRigTempo,
    rigTempo,
    tempoOnStart,
    tempoChannel,
    beforeSong,
    savedSong,
  };
}

export type PerformanceSong = ReturnType<typeof usePerformanceSong>;
