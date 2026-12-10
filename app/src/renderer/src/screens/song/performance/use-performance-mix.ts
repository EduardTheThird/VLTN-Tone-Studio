// The open song's mix on the Performance screen: the drums and bass choice, the mixer levels, the track buses and what each imported
// track counts as for the practice mute.
import { useEffect, useRef, useState } from "react";
import { selectWholeSongStems, useSong } from "@/song/store";
import type { Mix } from "@/song/stems/mix";
import type { TrackBuses } from "@/song/stems/player";
import { busDefaults, mixDefaults } from "@/song/tracks";
import { applyPartChoices, defaultPartChoices, partKeysOf, readPartChoices, type PartChoices } from "@/song/band/part-choice";
import { readCountsAs, usePracticeMute, type CountsAs } from "@/song/performance/practice-mute";
import type { PerformanceSong } from "./use-performance-song";
import { useStableCallback } from "./use-stable-callback";

export function usePerformanceMix({ options, missingParts, tracks, stems }: PerformanceSong) {
  // The drums and bass choice: the original, the generated track or both. A song that saved none starts from the default for its parts,
  // and its mix is set to match. A saved choice is already in the saved mix.
  const [partChoice, setPartChoice] = useState<PartChoices>(() =>
    readPartChoices(options.partChoice, defaultPartChoices(missingParts, partKeysOf(tracks, stems))),
  );
  const partChoiceNow = useRef(partChoice);
  const withPartChoice = (base: Mix): Mix =>
    options.partChoice === undefined ? applyPartChoices(base, partChoiceNow.current, partKeysOf(tracks, stems)) : base;
  /** Changes the drums or bass choice and sets the mix to match. Only mute levels change, so this also works during playback. */
  const choosePart = useStableCallback((patch: Partial<PartChoices>) => {
    const next = { ...partChoiceNow.current, ...patch };
    partChoiceNow.current = next;
    setPartChoice(next);
    const now = useSong.getState();
    setMix((current) => applyPartChoices(current, next, partKeysOf(now.tracks ?? {}, selectWholeSongStems(now))));
  });
  // An imported track starts on the bus, volume and pan it saved; a choice the song made since then wins.
  const [mix, setMix] = useState<Mix>(() => withPartChoice({ ...mixDefaults(tracks), ...options.mix }));
  // The mix as last read or saved: the Stems tab saves into the same options, so only what changed here is written.
  const savedMix = useRef<Mix | null>(options.mix);
  // What each imported track counts as for the practice mute. It is saved with the song, since only that song's tracks have these names.
  const [countsAs, setCountsAs] = useState<Record<string, CountsAs>>(() => readCountsAs(options));
  const practiceKinds = usePracticeMute((s) => s.kinds);
  const [trackBuses, setTrackBuses] = useState<TrackBuses>(() => ({ ...busDefaults(tracks), ...options.trackBuses }));
  useEffect(() => {
    setMix((current) => ({ ...mixDefaults(tracks), ...current }));
    setTrackBuses((current) => ({ ...busDefaults(tracks), ...current }));
  }, [tracks]);
  return { partChoice, partChoiceNow, choosePart, mix, setMix, savedMix, countsAs, setCountsAs, practiceKinds, trackBuses, setTrackBuses };
}

export type PerformanceMixState = ReturnType<typeof usePerformanceMix>;
