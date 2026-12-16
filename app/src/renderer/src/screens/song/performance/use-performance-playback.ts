// Keeps the open song's player and saved settings in step with the Performance screen: values the song analysis writes are read back,
// the edited values are saved, and the player gets the mix, buses, metronome and song shape.
import { useEffect, useMemo, useRef } from "react";
import { defaultMix, mergeMix, type Mix } from "@/song/stems/mix";
import { parseSections } from "@/song/performance/sections";
import { sectionCalls as callsFor } from "@/song/performance/section-calls";
import { useClickSamples } from "@/song/performance/click-samples";
import type { PcmAudio } from "@/song/types";
import { getSetting, readOptions, setSetting } from "@/song/performance/settings";
import { playerShapeFromOptions } from "@/song/performance/song-shape";
import { readTempoSource } from "@/song/performance/tempo-source";
import { parseAnalysis } from "@/song/analysis/song-analysis";
import { loudnessFromOptions, normalisingGain } from "@/song/audio/loudness";
import { mixDefaults } from "@/song/tracks";
import { applyPartChoices, muteSilencedParts, partKeysOf, type PartChoices } from "@/song/band/part-choice";
import { pedalDrumMix } from "@/song/performance/pedal-drums";
import { effectiveMute, practiceSet, readCountsAs, type PracticeTracks } from "@/song/performance/practice-mute";
import { useSongAnalysis } from "../use-song-analysis";
import { readNumber, type SongValues } from "./use-song-values";
import type { PerformanceSong } from "./use-performance-song";
import type { PerformanceMixState } from "./use-performance-mix";
import type { PerformanceCues } from "./use-performance-cues";
import type { PerformanceLive } from "./use-performance-session";

export function usePerformancePlayback(song: PerformanceSong, values: SongValues, mixState: PerformanceMixState, cues: PerformanceCues, live: PerformanceLive) {
  const { key, settingsVersion, tracks, stems, grid } = song;
  const { bpm, tempoSource, beats, firstBeat, shift, capo, volume, metronome, lead, soundOwn, sounds, sectionList, chordChoice, loudness, shapeVersion, sectionCalls } =
    values;
  const { mix, setMix, savedMix, partChoice, partChoiceNow, countsAs, setCountsAs, practiceKinds, trackBuses } = mixState;
  const { playingChoices, drums } = cues;
  const { session, player, clock } = live;
  const analysis = useSongAnalysis();
  // The song runner writes the analysis into the song's settings, outside this screen. The values shown here are read again after each write.
  useEffect(() => {
    const options = readOptions<Record<string, unknown>>(key, {});
    const saved = parseAnalysis(options.analysis);
    values.setBpm(readNumber(getSetting(key, ":bpm"), 120, 30, 300));
    values.setTempoSource(readTempoSource(options));
    values.setFirstBeat(typeof options.firstBeat === "number" && Number.isFinite(options.firstBeat) && options.firstBeat >= 0 ? options.firstBeat : 0);
    values.setBeats(readOptions(key, { beats: 4 }).beats);
    values.setBeatsManual(options.beatsSource === "manual");
    values.setSectionList(parseSections(options.sections));
    values.setSuggested(saved?.sections ?? []);
    values.setBassLine(saved?.bassLine?.beats ?? null);
    values.setLoudness(loudnessFromOptions(getSetting(key, ":options")));
    values.setSilence(saved?.silence ? { songKey: key, ends: saved.silence } : null);
  }, [analysis.revision, key]);
  const observedSettings = useRef({
    key,
    bpm: getSetting(key, ":bpm"),
    sections: JSON.stringify(readOptions(key, { sections: [] }).sections),
    firstBeat: readOptions(key, { firstBeat: 0 }).firstBeat,
    beats: readOptions(key, { beats: 4 }).beats,
  });
  useEffect(() => {
    const saved = readOptions(key, { sections: [], firstBeat: 0, beats: 4 });
    const next = { key, bpm: getSetting(key, ":bpm"), sections: JSON.stringify(saved.sections), firstBeat: saved.firstBeat, beats: saved.beats };
    const previous = observedSettings.current;
    observedSettings.current = next;
    if (previous.key !== key) return;
    // Read only fields that actually changed in storage, so unrelated saves cannot overwrite an in-progress local edit.
    if (previous.bpm !== next.bpm) values.setBpm(readNumber(next.bpm, 120, 30, 300));
    if (previous.firstBeat !== next.firstBeat) values.setFirstBeat(next.firstBeat);
    if (previous.beats !== next.beats) values.setBeats(next.beats);
    if (previous.sections !== next.sections)
      values.setSectionList((current) => (JSON.stringify(current) === JSON.stringify(parseSections(saved.sections)) ? current : parseSections(saved.sections)));
  }, [key, settingsVersion]);
  const detectTempo = (analyseAgain: boolean) => {
    if (analyseAgain) analysis.analyseAgain();
    else analysis.detect();
  };
  // Finds the beat again from the typed tempo. The run keeps the typed tempo as the performer's own, and Undo is one of its notices.
  const findBeat = (lock: boolean) => analysis.findBeat({ tempoHint: bpm, lockTempo: lock });
  // A tempo the performer set, by hand, by tapping or from the chart: the beat can be found again from it.
  const typedTempo = tempoSource === "manual" || tempoSource === "tap" || tempoSource === "chart";

  // Nothing is saved until the performer or an analysis chooses a tempo. Writing on mount would save the 120 default as if it were chosen.
  useEffect(() => {
    if (!tempoSource) return;
    try {
      setSetting(key, ":bpm", String(bpm));
    } catch (e) {
      session.fail(e);
    }
  }, [session, key, bpm, tempoSource]);
  useEffect(() => {
    // Read the saved options again. `options` holds what was saved when the song opened, so after a change here (choosing the generated
    // drums, say) it would bring the old mix back and the next save would write it over the new one.
    const saved = readOptions(key, { mix: defaultMix(), partChoice: undefined as PartChoices | undefined });
    const base = { ...mixDefaults(tracks), ...saved.mix };
    setMix(saved.partChoice === undefined ? applyPartChoices(base, partChoiceNow.current, partKeysOf(tracks, stems)) : base);
    setCountsAs(readCountsAs(readOptions(key, {})));
  }, [player]);
  // A normalised song is raised or lowered as a whole: every track gets the same gain, so the balance stays as it was mixed.
  const songGain = loudness.normalise && loudness.lufs !== null ? normalisingGain(loudness.lufs, loudness.peakDb) : 1;
  // The player plays the song's mix with the practice mute on top. The practice mute is never written into `mix`, which is what is saved.
  const practiceTracks = useMemo<PracticeTracks>(
    () => ({ keys: player?.names ?? [], info: tracks, split: !!stems && Object.keys(stems).length > 0, countsAs }),
    [player, tracks, stems, countsAs],
  );
  // A track the drums and bass choice turns off never plays, whatever its saved mute says, so the player matches the mixer's badges.
  const playedMix = useMemo(
    () =>
      pedalDrumMix(
        effectiveMute(muteSilencedParts(mix, playingChoices, partKeysOf(tracks, stems)), practiceSet(practiceKinds), practiceTracks),
        practiceTracks,
        drums.plays === "pedal",
      ),
    [mix, playingChoices, tracks, stems, practiceKinds, practiceTracks, drums.plays],
  );
  useEffect(() => {
    player?.setMix(playedMix, songGain);
  }, [player, playedMix, songGain]);
  useEffect(() => {
    player?.setTrackBuses(trackBuses);
  }, [player, trackBuses]);
  useEffect(() => {
    try {
      const saved = readOptions<{ mix?: Mix }>(key, {});
      const mergedMix = mergeMix(saved.mix, savedMix.current, mix);
      savedMix.current = mix;
      setSetting(
        key,
        ":options",
        JSON.stringify({
          ...saved,
          firstBeat,
          beats,
          shift,
          capo,
          clock: session.manualClock,
          volume,
          mix: mergedMix,
          trackBuses,
          practiceKinds: countsAs,
          partChoice,
          chordChoice,
          lyricsLanguage: readOptions(key, { lyricsLanguage: "auto" }).lyricsLanguage,
          metronomeMode: metronome,
          countInBars: lead.countInBars,
          metronomeSound: soundOwn.sound,
          countInSound: soundOwn.countInSound,
          preRollBeats: lead.preRollBeats,
          startDelay: lead.startDelay,
          sections: sectionList,
          sectionCalls,
        }),
      );
    } catch (e) {
      session.fail(e);
    }
  }, [session, key, firstBeat, beats, shift, capo, clock, volume, mix, trackBuses, countsAs, partChoice, chordChoice, metronome, lead, soundOwn, sectionList, sectionCalls]);
  useEffect(() => {
    player?.setMetronome({
      mode: metronome,
      bpm: grid && grid.bpm > 0 ? grid.bpm : bpm,
      beats: grid?.beatsPerBar ?? beats,
      ...(grid && grid.beats.length > 1 ? { grid } : {}),
      volume,
      firstBeat,
      sound: sounds.sound,
      countInSound: sounds.countInSound,
    });
  }, [player, metronome, bpm, beats, grid, volume, firstBeat, sounds]);
  // The spoken section calls ride the click output one bar before each section of a kind the performer recorded a call for.
  const samples = useClickSamples();
  useEffect(() => {
    if (!player) return;
    if (!sectionCalls) {
      player.setGuides([]);
      return;
    }
    const tempo = grid && grid.bpm > 0 ? grid.bpm : bpm;
    const leadBeats = grid?.beatsPerBar ?? beats;
    const guides: { time: number; audio: PcmAudio }[] = [];
    for (const call of callsFor(sectionList, leadBeats, grid ?? undefined, firstBeat, 60 / tempo)) {
      const audio = samples[call.kind]?.audio;
      if (audio) guides.push({ time: call.time, audio });
    }
    player.setGuides(guides);
  }, [player, sectionCalls, sectionList, grid, bpm, beats, firstBeat, samples]);
  // The song's trim, fades and end are read from its stored options, so a player always takes the song's own values.
  const playedShapeSignature = JSON.stringify(playerShapeFromOptions(getSetting(key, ":options")));
  useEffect(() => {
    // A rehearsal range owns the player's shape until the rehearsal ends.
    if (session.state.rehearsal) return;
    const start = player?.start,
      end = player?.duration;
    player?.setShape(playerShapeFromOptions(getSetting(key, ":options")));
    if (start !== player?.start || end !== player?.duration) {
      session.cancelStart();
      session.invalidatePreparation();
    }
  }, [player, key, shapeVersion, playedShapeSignature]);
  useEffect(() => {
    try {
      localStorage.setItem("vltn.performance.metronome", String(metronome));
    } catch (e) {
      session.fail(e);
    }
  }, [session, metronome]);
  return { analysis, detectTempo, findBeat, typedTempo, practiceTracks };
}

export type PerformancePlayback = ReturnType<typeof usePerformancePlayback>;
