// The reader: the song's chart, lyrics and chords. It shows under the Play view and fills the screen in stage mode, so it always stays mounted.
import type { ComponentProps, ReactNode } from "react";
import { effectiveBpm } from "@/song/performance/speed";
import { ScreenBoundary } from "@/components/ScreenBoundary";
import { StageView } from "../StageView";
import { RigStageNext } from "../RigTable";
import type { PerformanceSong } from "./use-performance-song";
import type { SongValues } from "./use-song-values";
import type { PerformanceLive } from "./use-performance-session";

/** What the stage view says when the song is not at its own speed or pitch. Null when it is. */
function speedNote(speed: { rate: number; semitones: number; cents: number }): string | null {
  if (speed.rate === 1 && speed.semitones === 0 && speed.cents === 0) return null;
  const signed = (value: number) => (value > 0 ? "+" : "") + value;
  const parts = [`Speed ${Math.round(speed.rate * 100)}%`];
  if (speed.semitones || speed.cents) parts.push(`Pitch ${signed(speed.semitones)} st${speed.cents ? ` ${signed(speed.cents)} ct` : ""}`);
  return parts.join(" · ");
}

export function StageReader({
  stage,
  setStage,
  song,
  values,
  live,
  drumsChip,
  pdf,
}: {
  stage: boolean;
  setStage: (value: boolean) => void;
  song: PerformanceSong;
  values: SongValues;
  live: PerformanceLive;
  drumsChip: ReactNode;
  pdf: ComponentProps<typeof StageView>["pdf"];
}) {
  const { key, grid, cueOptions } = song;
  const { bpm, beats, firstBeat, chart, lyrics, shownLyrics, capo, spellingKey, saveChart, applyImportedMetadata, setSoloVersion, sectionList } = values;
  const { session, chords, shapeShift, speed } = live;
  return (
    <ScreenBoundary name="Performance stage">
      <StageView
        drumsChip={drumsChip}
        session={session}
        stage={stage}
        onExitStage={() => setStage(false)}
        chart={chart}
        lyrics={lyrics}
        shownLyrics={shownLyrics}
        chords={chords}
        shift={shapeShift}
        songKey={spellingKey}
        onSaveChart={saveChart}
        onImportMetadata={applyImportedMetadata}
        beat={{ bpm: effectiveBpm(bpm, speed.rate), beats, firstBeat, grid }}
        speedNote={speedNote(speed)}
        pdf={pdf}
        settingsKey={key}
        rigNext={<RigStageNext value={cueOptions.rig} sections={sectionList} chart={chart} />}
        soloScale={{ storageKey: key, capo, onChange: () => setSoloVersion((v) => v + 1) }}
      />
    </ScreenBoundary>
  );
}
