import { useEffect, useMemo, useRef, useState } from "react";
import { effectiveBpm } from "@/song/performance/speed";
import { leftPerformance, type PerformanceSession } from "@/song/performance/session";
import { useSong } from "@/song/store";
import { useSongLibrary } from "@/song/library";
import { fallbackReason } from "@/song/band/drum-source";
import { ScreenBoundary } from "@/components/ScreenBoundary";
import { ChordVoicings } from "./ChordVoicings";
import { useBandPanel } from "./band-panel-state";
import { DrumsChip } from "./DrumsChip";
import { TransportBar } from "./TransportBar";
import { readPerformanceView, savePerformanceView, type PerformanceView as ViewName } from "./PerformanceViews";
import { usePerformanceSong } from "./performance/use-performance-song";
import { useSongValues } from "./performance/use-song-values";
import { usePerformanceMix } from "./performance/use-performance-mix";
import { usePerformanceCues } from "./performance/use-performance-cues";
import { usePerformanceSession } from "./performance/use-performance-session";
import { usePerformanceAudience } from "./performance/use-performance-audience";
import { usePerformancePlayback } from "./performance/use-performance-playback";
import { useStableCallback } from "./performance/use-stable-callback";
import { PerformanceNotices } from "./performance/PerformanceNotices";
import { PlayView } from "./performance/PlayView";
import { StageReader } from "./performance/StageReader";
import { ThisSongView } from "./performance/ThisSongView";
import { LyricsView } from "./performance/LyricsView";
import { MidiView } from "./performance/MidiView";
import { SetupView } from "./performance/SetupView";

let sessionId = 0;
/** `shown` is false while another Song tab is up: the session keeps playing, but its view keys do nothing (see `PerformanceSession.shown`). */
export function PerformancePanel({ shown = true, requestedView }: { shown?: boolean; requestedView?: ViewName }) {
  const source = useSong((s) => s.source);
  const generation = useMemo(() => ++sessionId, [source]);
  const [stage, setStage] = useState(false);
  // A song handed over to the next song's session is held by the library until that session takes it up. Leaving Performance
  // before then pauses the set, which stops the held song. Checked later, so a StrictMode re-run does not pause it.
  useEffect(
    () => () => {
      setTimeout(() => {
        if (leftPerformance() && useSongLibrary.getState().handover) useSongLibrary.getState().pausePlaylist();
      }, 0);
    },
    [],
  );
  return <PerformanceView key={generation} stage={stage} setStage={setStage} shown={shown} requestedView={requestedView} />;
}

/**
 * Composes the performance screen. The MIDI session, scheduler and transport live in `PerformanceSession`, the screen's state in the
 * hooks under `performance/`. Every view stays mounted, so the reader, the transport and anything chosen in a view survive a switch;
 * the views other than Play are memoised, so a hidden view re-renders only when its own inputs change.
 */
function PerformanceView({
  stage,
  setStage,
  shown,
  requestedView,
}: {
  stage: boolean;
  setStage: (value: boolean) => void;
  shown: boolean;
  requestedView?: ViewName;
}) {
  const song = usePerformanceSong();
  const sessionRef = useRef<PerformanceSession | null>(null);
  const values = useSongValues(song, sessionRef);
  const mixState = usePerformanceMix(song);
  const cues = usePerformanceCues(song, values, mixState);
  const [view, setView] = useState<ViewName>(() => requestedView ?? readPerformanceView());
  const chooseView = useStableCallback((next: ViewName) => {
    setView(next);
    savePerformanceView(next);
  });
  const live = usePerformanceSession({ song, values, mix: mixState, cues, stage, setStage, shown, sessionRef });
  const pdfState = usePerformanceAudience(song, values, live);
  const playback = usePerformancePlayback(song, values, mixState, cues, live);
  useEffect(() => {
    if (requestedView) setView(requestedView);
  }, [requestedView]);
  const { source, key, library, queued, savedSong, grid, cueOptions } = song;
  const { bpm, beats, firstBeat, sectionList, chart, shift, capo } = values;
  const { session, player, playing, speed, inputReady, chords, shapeShift } = live;
  const openWhatPlays = () => {
    setStage(false);
    chooseView("song");
    useBandPanel.getState().show(true);
  };
  const drumsChip = (
    <DrumsChip choice={mixState.partChoice.drums} source={cues.drums} fallbackWhy={fallbackReason(cues.drums, live.outputConnected)} onOpen={openWhatPlays} />
  );
  const clickEnabled = values.metronome !== "off" || values.leadIn.countInBars > 0;
  const songTitle = savedSong?.title || source?.name || "";
  /** A view's wrapper shows only when it is selected and stage mode is off. Stage mode hides every view except the reader. */
  const shownView = (name: ViewName) => (!stage && view === name ? "contents" : "none");
  return (
    <section data-theme={live.theme} className="flex min-h-0 flex-1 flex-col overflow-hidden border-t border-seam" aria-label="Performance">
      {/* The scroll area ends where the transport bar starts, so the bar never covers the last card. */}
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-1 pt-4 pb-5">
        <div style={{ display: stage ? "none" : "contents" }}>
          <PerformanceNotices
            session={session}
            setStage={setStage}
            view={view}
            onView={chooseView}
            practiceKinds={mixState.practiceKinds}
            practiceTracks={playback.practiceTracks}
            songKey={key}
            sections={sectionList}
            playing={playing || library.playlistPlaying}
            rehearsing={live.rehearsing}
            partNote={song.partNote}
            analysis={playback.analysis}
          />
        </div>
        <div style={{ display: shownView("play") }}>
          <PlayView stage={stage} song={song} values={values} mixState={mixState} cues={cues} live={live} playback={playback} drumsChip={drumsChip} />
        </div>
        <div style={{ display: shownView("song") }}>
          <ThisSongView
            session={session}
            source={source}
            stems={song.stems}
            songKey={key}
            savedSong={savedSong}
            songs={library.index.songs}
            playing={playing}
            playlistPlaying={library.playlistPlaying}
            busy={!!library.busy}
            inputReady={inputReady}
            playerDuration={player?.duration ?? 0}
            sections={sectionList}
            onSections={values.setSectionList}
            suggested={values.suggested}
            bassLine={values.bassLine}
            bpm={bpm}
            beats={beats}
            firstBeat={firstBeat}
            onFirstBeat={values.setFirstBeat}
            onTempo={values.changeTempo}
            typedTempo={playback.typedTempo}
            shift={shift}
            shapeShift={shapeShift}
            capo={capo}
            spellingKey={values.spellingKey}
            onSpellingKey={values.setSpellingKey}
            soloVersion={values.soloVersion}
            onShapeVersion={values.setShapeVersion}
            silence={values.silence}
            loudness={values.loudness}
            onLoudness={values.setLoudness}
            chart={chart}
            chords={chords}
            partChoices={mixState.partChoice}
            playingChoices={cues.playingChoices}
            drumsFellBack={cues.drumsFellBack}
            hasRhythmCues={cues.hasRhythmCues}
            onPartChoice={mixState.choosePart}
            onView={chooseView}
            stage={stage}
          />
        </div>
        <div style={{ display: stage || view === "play" ? "contents" : "none" }}>
          <StageReader stage={stage} setStage={setStage} song={song} values={values} live={live} drumsChip={drumsChip} pdf={pdfState} />
        </div>
        <div style={{ display: shownView("midi") }}>
          <MidiView
            session={session}
            source={source}
            songKey={key}
            songTitle={songTitle}
            songs={library.index.songs}
            playing={playing}
            playlistPlaying={library.playlistPlaying}
            cueOptions={cueOptions}
            pedalSettings={song.pedalSettings}
            chart={chart}
            onSaveChart={values.saveChart}
            sections={sectionList}
            bpm={bpm}
            beats={beats}
            beatsPerBar={grid?.beatsPerBar ?? beats}
            firstBeat={firstBeat}
            clickEnabled={clickEnabled}
            drumsChoice={mixState.partChoice.drums}
            drums={cues.drums}
            onPartChoice={mixState.choosePart}
            cues={cues.parsed.cues}
            hasCues={cues.sessionCues.length > 0}
            hasRhythmCues={cues.hasRhythmCues}
            clock={live.clock}
            tempoOnStart={song.tempoOnStart}
            timecodeEnabled={cues.timecode.enabled}
            outputConnected={live.outputConnected}
            outputName={live.outputName}
            armed={live.armed}
            rigTempo={song.rigTempo}
            songRigTempo={song.songRigTempo}
            onRigTempo={values.saveRigTempo}
            midiFile={values.midiFile}
            onMidiFile={values.saveMidiFile}
            timecodeOffset={values.timecodeOffset}
            onTimecodeOffset={values.saveTimecodeOffset}
            onView={chooseView}
          />
        </div>
        <div style={{ display: shownView("setup") }}>
          <SetupView
            session={session}
            player={player}
            reveal={requestedView === "setup" || view === "setup"}
            clickEnabled={clickEnabled}
            songTitle={songTitle}
            setPosition={queued ? library.position : undefined}
            inputReady={inputReady}
            songs={library.index.songs}
            locked={playing || live.starting || !!library.playlistPlaying}
          />
        </div>
        <div style={{ display: shownView("lyrics") }}>
          <LyricsView
            session={session}
            stems={song.stems}
            storageKey={key}
            chart={chart}
            onSaveChart={values.saveChart}
            shift={shift}
            onShift={values.setShift}
            songKey={values.spellingKey}
            capo={capo}
            onCapo={values.setCapo}
            onLyrics={values.setLyrics}
            onShownLyrics={values.setShownLyrics}
            chords={chords}
            analysing={live.analysing}
            chordChoice={values.chordChoice}
            onChordChoice={values.setChordChoice}
            automaticSource={values.automaticSource}
            chordSource={values.harmony?.name ?? ""}
            onSelectChord={values.setSelectedChord}
          />
        </div>
        <div style={{ display: stage ? "none" : "contents" }}>
          <ChordVoicings chord={values.selectedChord} onClose={() => values.setSelectedChord(null)} />
        </div>
      </div>
      {!stage && (
        <ScreenBoundary name="Performance transport bar">
          <TransportBar session={session} bpm={effectiveBpm(bpm, speed.rate)} beats={beats} firstBeat={firstBeat} grid={grid} />
        </ScreenBoundary>
      )}
    </section>
  );
}
