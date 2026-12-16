// The This song view: the song's analysis, speed, shape, key, solo scale, imports, loudness, band and sections.
// Memoised: its handlers keep their identity (see use-stable-callback.ts), so it re-renders only when what it shows changes, not on every
// change elsewhere on the Performance screen.
import { memo, useState } from "react";
import type { LibrarySong } from "@shared/song-library";
import { pcmMemoryShape } from "@/song/audio/playback-pcm";
import type { PartChoices } from "@/song/band/part-choice";
import type { PerformanceSession } from "@/song/performance/session";
import type { Section } from "@/song/performance/sections";
import type { TempoSource } from "@/song/performance/tempo-source";
import type { DetectedSection } from "@/song/analysis/sections";
import type { BassLineBeat } from "@/song/analysis/bass-line";
import type { SongLoudness } from "@/song/audio/loudness";
import type { Stems } from "@/song/types";
import { ScreenBoundary } from "@/components/ScreenBoundary";
import { AnalysisCard } from "../AnalysisCard";
import { SpeedControls } from "../SpeedControls";
import { SongShapeControls } from "../SongShapeControls";
import { RehearsalRanges } from "../RehearsalRanges";
import { SongKey } from "../SongKey";
import { SoloScales } from "../SoloScales";
import { SongMapImport } from "../SongMapImport";
import { TrackImport } from "../TrackImport";
import { SongLoudnessControl } from "../SongLoudnessControl";
import { BandPanel, BandPanelButton } from "../BandPanel";
import { SectionEditor } from "../SectionEditor";
import { SongTriggerField } from "../SongTriggerField";
import { useSongAnalysis } from "../use-song-analysis";
import type { PerformanceView as ViewName } from "../PerformanceViews";
import type { PerformanceSong } from "./use-performance-song";
import type { SongValues } from "./use-song-values";
import type { PerformanceLive } from "./use-performance-session";

export interface ThisSongViewProps {
  /** Stage mode is on: a rehearsal range cannot start. */
  stage: boolean;
  session: PerformanceSession;
  source: PerformanceSong["source"];
  stems: Stems | null;
  songKey: string;
  savedSong: LibrarySong | undefined;
  songs: readonly LibrarySong[];
  playing: boolean;
  playlistPlaying: boolean;
  busy: boolean;
  inputReady: boolean;
  playerDuration: number;
  sections: Section[];
  onSections: (sections: Section[]) => void;
  suggested: DetectedSection[];
  bassLine: BassLineBeat[] | null;
  bpm: number;
  beats: number;
  firstBeat: number;
  onFirstBeat: (value: number) => void;
  onTempo: (value: number, source: TempoSource) => void;
  typedTempo: boolean;
  shift: number;
  shapeShift: number;
  capo: number;
  spellingKey: string | undefined;
  onSpellingKey: (key: string | undefined) => void;
  soloVersion: number;
  onShapeVersion: SongValues["setShapeVersion"];
  silence: SongValues["silence"];
  loudness: SongLoudness;
  onLoudness: (value: SongLoudness) => void;
  chart: string;
  chords: PerformanceLive["chords"];
  partChoices: PartChoices;
  playingChoices: PartChoices;
  drumsFellBack: boolean;
  hasRhythmCues: boolean;
  onPartChoice: (patch: Partial<PartChoices>) => void;
  onView: (view: ViewName) => void;
}

export const ThisSongView = memo(function ThisSongView({
  session,
  source,
  stems,
  songKey: key,
  stage,
  savedSong,
  songs,
  playing,
  playlistPlaying,
  busy,
  inputReady,
  playerDuration,
  sections: sectionList,
  onSections,
  suggested,
  bassLine,
  bpm,
  beats,
  firstBeat,
  onFirstBeat,
  onTempo,
  typedTempo,
  shift,
  shapeShift,
  capo,
  spellingKey,
  onSpellingKey,
  soloVersion,
  onShapeVersion,
  silence,
  loudness,
  onLoudness,
  chart,
  chords,
  partChoices,
  playingChoices,
  drumsFellBack,
  hasRhythmCues,
  onPartChoice,
  onView,
}: ThisSongViewProps) {
  const analysis = useSongAnalysis();
  // Whether the song has no clear third; the key panel owns the saved choice and reports it, so the solo scale follows at once.
  const [noThird, setNoThird] = useState<boolean | undefined>(undefined);
  return (
    <ScreenBoundary name="Performance this song">
      <AnalysisCard
        sectionCount={sectionList.length}
        analysis={analysis}
        hasSong={!!source}
        analyseDisabled={!source || playing || playlistPlaying || busy}
        onAnalyseAgain={() => analysis.analyseAgain()}
      />
      <p className="text-xs text-silkscreen-3">Saved with this song.</p>
      <SpeedControls session={session} bpm={bpm} />
      <SongShapeControls
        key={key}
        songKey={key}
        audio={source?.audio ?? null}
        silence={silence?.songKey === key ? silence.ends : null}
        onChange={() => onShapeVersion((v) => v + 1)}
      />
      <RehearsalRanges session={session} songKey={key} stage={stage} />
      <SongKey
        stems={stems}
        original={source?.audio}
        storageKey={key}
        shift={shift}
        libraryKey={savedSong?.key ?? undefined}
        onSpellingKey={onSpellingKey}
        onNoThird={setNoThird}
        sections={sectionList}
      />
      <h3 className="text-sm font-semibold">Solo scale</h3>
      <SoloScales key={`${key}:${soloVersion}`} songKey={spellingKey} shift={shapeShift} capo={capo} storageKey={key} noThird={noThird} />
      <SongMapImport
        songKey={key}
        libraryId={source?.libraryId}
        playing={playing || playlistPlaying}
        title={savedSong?.title || source?.name || ""}
        durationSeconds={source ? pcmMemoryShape(source.audio).frames / source.audio.sampleRate : 0}
      />
      <TrackImport playing={playing || playlistPlaying} />
      <SongLoudnessControl audio={source?.audio ?? null} storageKey={key} value={loudness} onChange={onLoudness} />
      <BandPanelButton sections={sectionList} partChoices={playingChoices} drumsFallback={drumsFellBack} />
      <BandPanel
        songKey={key}
        playing={playing || playlistPlaying}
        audioPlaying={playing}
        chart={chart}
        chords={chords}
        sections={sectionList}
        beats={beats}
        bpm={bpm}
        firstBeat={firstBeat}
        typedTempo={typedTempo}
        onMetronome={(tempo, first) => {
          onTempo(tempo, "detected");
          onFirstBeat(first);
        }}
        getPosition={() => session.position}
        onPlayFrom={(seconds) => void session.seek(seconds).then(() => session.startPlayback())}
        partChoices={partChoices}
        pedalCues={hasRhythmCues}
        onOpenMidi={() => onView("midi")}
        onPartChoice={onPartChoice}
        bassLine={bassLine}
        sectionHints={suggested}
        libraryKey={savedSong?.key ?? undefined}
      />
      <SectionEditor
        sections={sectionList}
        onSections={onSections}
        suggested={suggested}
        duration={playerDuration}
        bpm={bpm}
        firstBeat={firstBeat}
        channels={source?.audio.channels ?? null}
      />
      <SongTriggerField songId={source?.libraryId} songs={songs} inputReady={inputReady} />
    </ScreenBoundary>
  );
});
