// Creates the open song's PerformanceSession and keeps it in step with the screen: the values it compares by identity, the view actions
// of the remote bindings, and the keyboard. The MIDI session, scheduler and transport themselves live in `PerformanceSession`.
import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { chordDisplayTranspose } from "@/song/performance/speed";
import { PerformanceSession, carriedInto, selectArmed, selectOutput, useSession, type Timing } from "@/song/performance/session";
import { recordTap, tapBpm } from "@/song/performance/rhythm";
import { readOptions } from "@/song/performance/settings";
import { generatedTrackKeysIn, songAudioId } from "@/song/analysis/song-analysis";
import { setSongPlaying } from "@/song/performance/playing-state";
import { useTheme } from "@/state/theme";
import { fallbackReason, settledArmed } from "@/song/band/drum-source";
import { usePedalDrumsCheck } from "@/song/performance/pedal-drums-check";
import { showToast } from "@/app/notify";
import { useChordAnalysis } from "../PerformanceAnalysis";
import { buildViewHost } from "../remote-view";
import type { PerformanceSong } from "./use-performance-song";
import type { SongValues } from "./use-song-values";
import type { PerformanceMixState } from "./use-performance-mix";
import type { PerformanceCues } from "./use-performance-cues";

interface SessionInputs {
  song: PerformanceSong;
  values: SongValues;
  mix: PerformanceMixState;
  cues: PerformanceCues;
  stage: boolean;
  setStage: (value: boolean) => void;
  shown: boolean;
  /** Set to the session once it exists, for the savers made before it (see use-song-values.ts). */
  sessionRef: RefObject<PerformanceSession | null>;
}

export function usePerformanceSession({ song, values, mix, cues, stage, setStage, shown, sessionRef }: SessionInputs) {
  const { bluetooth, midiConfig, library, queued, options, tempoOnStart, tempoChannel, clockGrid, beforeSong, rigTempo, grid, source, stems, tracks, key } =
    song;
  const { bpm, beats, sectionList, leadIn, shift, capo, harmony, bass, metronome, setMetronome, changeTempo } = values;
  const { parsed, sessionCues, timecode, setHeldArmed, setHeldUncertain, drums, drumsFellBack } = cues;
  const [session] = useState(
    () =>
      new PerformanceSession({
        initialClock: !midiConfig.tempoOnStart && options.clock === true,
        carried: carriedInto(library.midiSession, { queued, playlistPlaying: !!library.playlistPlaying }),
        initial: {
          bluetooth,
          tempoOnStart,
          tempoChannel,
          savedOutput: midiConfig.output,
          savedInput: midiConfig.input,
          queued,
          playlistPlaying: !!library.playlistPlaying,
          busy: !!library.busy,
          cues: sessionCues,
          routedCues: parsed.routed,
          parseError: parsed.error,
          bpm,
          rhythmTempo: parsed.rhythmTempo,
          clockGrid,
          preparationSettings: beforeSong,
          sections: sectionList,
          bindings: midiConfig.bindings,
          timecode,
        },
      }),
  );
  sessionRef.current = session;
  const player = useSession(session, (s) => s.player);
  const playing = useSession(session, (s) => s.playing);
  const starting = useSession(session, (s) => s.starting);
  const rehearsing = useSession(session, (s) => s.rehearsal);
  const theme = useTheme((s) => s.theme);
  useEffect(() => useTheme.getState().setPlaying(playing), [playing]);
  const armed = useSession(session, selectArmed);
  const outputConnected = useSession(session, (s) => selectOutput(s)?.state === "connected");
  const outputName = useSession(session, (s) => selectOutput(s)?.name || "MIDI output");
  useEffect(() => setHeldArmed((held) => settledArmed(held, armed, playing)), [armed, playing]);
  const pedalUncertain = usePedalDrumsCheck((s) => s.since !== null);
  useEffect(() => setHeldUncertain((held) => settledArmed(held, pedalUncertain, playing)), [pedalUncertain, playing]);
  // A fallback is announced once per song start.
  useEffect(() => {
    if (!playing || !drumsFellBack) return;
    if (drums.reason === "check-pedal") {
      showToast({
        tone: "info",
        title: "Fallback drums off",
        body: "The RC-10R may still be playing. Say it is silent to use the fallback drums from the next Play.",
        action: { label: "The RC-10R is silent", run: () => usePedalDrumsCheck.getState().clear() },
      });
      return;
    }
    if (drums.reason !== "not-armed") return;
    showToast({
      tone: "info",
      title: `RC-10R not reachable (${fallbackReason(drums, outputConnected)})`,
      body: `Playing ${drums.plays} drums.`,
    });
    // Once per start: the drums are held while playing, so only the start changes this.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing]);
  // The Library's batch analysis waits while a song plays, so it is told when this panel's session starts or stops.
  useEffect(() => {
    setSongPlaying(playing);
  }, [playing]);
  useEffect(() => () => setSongPlaying(false), []);
  const clock = useSession(session, (s) => s.clock);
  const speed = useSession(session, (s) => s.speed);
  const inputReady = useSession(session, (s) => s.inputId !== "");
  // The chord names and shapes on screen: the chart transpose, plus the pitch when the chords follow it, less the capo.
  const shapeShift = shift + chordDisplayTranspose(speed.semitones, capo, speed.applyToChords);
  // Generated parts do not change the audio the chords were analysed under (see songAudioId), so the saved chords stay after Generate.
  const audioId = useMemo(
    () => (source ? songAudioId(source.audio, stems, generatedTrackKeysIn(readOptions<Record<string, unknown>>(key, {}))) : ""),
    [source, stems, tracks, key],
  );
  const { chords, analysing } = useChordAnalysis(session, harmony, bass, { songKey: key, audioId }, !!stems);

  useEffect(() => session.loadSong(source, stems), [session, source, stems]);
  useEffect(() => {
    session.locked = stage;
  }, [session, stage]);
  useEffect(() => {
    session.shown = shown;
  }, [session, shown]);
  useEffect(() => {
    session.bind();
    return () => session.dispose();
  }, [session]);
  // Lead-in before a start. Memoised: the session compares inputs by identity, so a new object every render would re-run it every render.
  const timing = useMemo<Timing>(
    () => ({
      countInBars: leadIn.countInBars,
      beatsPerBar: grid?.beatsPerBar ?? beats,
      ...(grid && grid.bpm > 0 ? { pulseBpm: grid.bpm } : {}),
      preRollBeats: leadIn.preRollBeats,
      startDelay: leadIn.startDelay,
    }),
    [leadIn, beats, grid],
  );
  // Tap tempo sets the song BPM only while stopped. The taps live in a ref so the key handler always sees the latest sequence.
  const tapsRef = useRef<number[]>([]);
  const tap = () => {
    tapsRef.current = recordTap(tapsRef.current, performance.now());
    const value = tapBpm(tapsRef.current);
    if (value && !session.state.playing) changeTempo(value, "tap");
  };
  // Key presses run their bindings (the T key taps the tempo by default). Typing in a field never does: the session checks that.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => void session.keyDown(e);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [session]);
  // Values owned by other stores; the session re-runs only the effects whose inputs changed.
  useEffect(() => {
    session.setRigClock(rigTempo?.clock);
    session.update({
      bluetooth,
      tempoOnStart,
      tempoChannel,
      savedOutput: midiConfig.output,
      savedInput: midiConfig.input,
      queued,
      playlistPlaying: !!library.playlistPlaying,
      busy: !!library.busy,
      cues: sessionCues,
      routedCues: parsed.routed,
      parseError: parsed.error,
      bpm,
      rhythmTempo: parsed.rhythmTempo,
      clockGrid,
      preparationSettings: beforeSong,
      timing,
      sections: sectionList,
      bindings: midiConfig.bindings,
      timecode,
    });
  });

  // The view actions of the remote bindings. The session is handed them again whenever the screen changes.
  useEffect(() => {
    session.setView(
      buildViewHost({
        stage,
        // A rehearsal range keeps stage mode closed until the rehearsal ends.
        setStage: (open) => {
          if (!open || !rehearsing) setStage(open);
        },
        metronome,
        setMetronome,
        mix: mix.mix,
        setMix: mix.setMix,
        tracks,
        partChoices: mix.partChoice,
        choosePart: mix.choosePart,
        tap,
      }),
    );
  });

  return { session, player, playing, starting, rehearsing, theme, armed, outputConnected, outputName, clock, speed, inputReady, shapeShift, chords, analysing, tap };
}

export type PerformanceLive = ReturnType<typeof usePerformanceSession>;
