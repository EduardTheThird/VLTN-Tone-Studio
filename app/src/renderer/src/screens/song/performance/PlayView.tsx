// The Play view: the timeline, transport, sections and mixer. It is the view shown while a song plays, so it always stays mounted.
import type { ReactNode } from "react";
import { effectiveBpm } from "@/song/performance/speed";
import { ScreenBoundary } from "@/components/ScreenBoundary";
import { SessionTimeline } from "../SessionTimeline";
import { AnalysisCard } from "../AnalysisCard";
import { PerformanceTransport } from "../PerformanceTransport";
import { SectionStrip } from "../SectionStrip";
import { PerformanceMix } from "../PerformanceMix";
import { PracticeMuteMenu } from "../PracticeMute";
import { saveLiveAsDefault } from "@/song/performance/sections";
import type { PerformanceSong } from "./use-performance-song";
import type { SongValues } from "./use-song-values";
import type { PerformanceMixState } from "./use-performance-mix";
import type { PerformanceCues } from "./use-performance-cues";
import type { PerformanceLive } from "./use-performance-session";
import type { PerformancePlayback } from "./use-performance-playback";

export function PlayView({
  stage,
  song,
  values,
  mixState,
  cues,
  live,
  playback,
  drumsChip,
}: {
  stage: boolean;
  song: PerformanceSong;
  values: SongValues;
  mixState: PerformanceMixState;
  cues: PerformanceCues;
  live: PerformanceLive;
  playback: PerformancePlayback;
  drumsChip: ReactNode;
}) {
  const { source, library, stems, tracks, setTrackInfo, clockFollows, clockHasBeats } = song;
  const { bpm, beats, changeTempo } = values;
  const { session, playing, speed } = live;
  const { analysis, detectTempo, findBeat, typedTempo } = playback;
  const { mix, setMix, trackBuses, setTrackBuses, countsAs, setCountsAs } = mixState;
  /** Writes the live loop and release choices into the sections' stored modes, which are saved with the song. */
  const saveSectionDefaults = () => values.setSectionList(saveLiveAsDefault(values.sectionList, session.state.sectionLive));
  return (
    <ScreenBoundary name="Performance play">
      {!stage && (
        <SessionTimeline
          session={session}
          songId={source ? (source.libraryId ?? source.name) : null}
          channels={source?.audio.channels ?? null}
          sampleRate={source?.audio.sampleRate ?? 0}
          barSeconds={(beats * 60) / effectiveBpm(bpm, speed.rate)}
        />
      )}
      <AnalysisCard
        quiet
        analysis={analysis}
        hasSong={!!source}
        analyseDisabled={!source || playing || library.playlistPlaying || !!library.busy}
        onAnalyseAgain={() => detectTempo(true)}
      />
      <ScreenBoundary name="Performance transport">
        <PerformanceTransport
          session={session}
          stage={stage}
          bpm={bpm}
          onBpm={(value) => changeTempo(value, "manual")}
          onDetect={() => detectTempo(false)}
          detectDisabled={!source || playing || library.playlistPlaying || !!library.busy || analysis.step !== null}
          detecting={analysis.detecting}
          beatHint={typedTempo ? { bpm, onFind: findBeat } : undefined}
          onConfirmTempo={typedTempo ? undefined : () => changeTempo(bpm, "manual")}
          metronome={{
            metronome: values.metronome,
            onMetronome: values.setMetronome,
            firstBeat: values.firstBeat,
            onFirstBeat: values.setFirstBeat,
            beats,
            onBeats: (value) => values.changeBeats(value),
            volume: values.volume,
            onVolume: values.setVolume,
            lead: values.lead,
            onLead: values.setLeadOwn,
            leadDefaults: values.leadDefaults,
            onLeadDefault: values.setLeadDefault,
            soundOwn: values.soundOwn,
            onSoundOwn: values.setSoundOwn,
            soundDefaults: values.soundDefaults,
            onSoundDefaults: values.setSoundDefault,
            sectionCalls: values.sectionCalls,
            onSectionCalls: values.setSectionCalls,
          }}
          onTap={live.tap}
          clockSource={{ choice: clockFollows, hasBeats: clockHasBeats, onChange: values.saveClockSource }}
          drumsChip={drumsChip}
        />
      </ScreenBoundary>
      <SectionStrip session={session} onSaveDefaults={saveSectionDefaults} />
      <div className="flex justify-end">
        <PracticeMuteMenu />
      </div>
      <PerformanceMix
        session={session}
        stems={stems}
        tracks={tracks}
        mix={mix}
        onMix={setMix}
        trackBuses={trackBuses}
        onTrackBus={(name, bus) => setTrackBuses((routes) => ({ ...routes, [name]: bus }))}
        onTrackInfo={setTrackInfo}
        partChoices={cues.playingChoices}
        pedalPlays={cues.drums.plays === "pedal"}
        drumsFallback={cues.drumsFellBack}
        countsAs={countsAs}
        onCountsAs={(trackKey, value) =>
          setCountsAs((current) => {
            const { [trackKey]: _dropped, ...rest } = current;
            return value === undefined ? rest : { ...rest, [trackKey]: value };
          })
        }
      />
    </ScreenBoundary>
  );
}
