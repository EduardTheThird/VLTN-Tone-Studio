// The MIDI view: the song's readiness checks, MIDI health, the RC-10R cards, the rig tempo and rig table, and the cue setup.
// Memoised: its handlers keep their identity (see use-stable-callback.ts), so it re-renders only when what it shows changes.
import { memo, useMemo, useState } from "react";
import type { LibrarySong } from "@shared/song-library";
import { TIMELINE_DIVISIONS, TIMELINE_ID } from "@/song/performance/rig-tempo";
import { pcmMemoryShape } from "@/song/audio/playback-pcm";
import { useSong } from "@/song/store";
import type { MidiFileOption } from "@/song/performance/smf";
import { useSession, type PerformanceSession } from "@/song/performance/session";
import { rc10rBenchLine, useBenchResults, type BenchResult } from "@/song/performance/bench-result";
import { buildCueSheet } from "@/song/performance/cue-sheet";
import type { Section } from "@/song/performance/sections";
import { readOptions, readSettings, setSetting } from "@/song/performance/settings";
import { songReadiness } from "@/song/performance/song-readiness";
import { useOutputSettings } from "@/song/audio/output-settings";
import { rc10rSettingChecks, songRc10rExpectations, useRc10rPedalReading } from "@/song/band/rc10r-pedal-state";
import { rhythmTransferStatus } from "@/song/band/rhythm-transfer";
import { rhythmControlOverrides, RHYTHM_DYNAMICS_CONTROLS, type RhythmControls } from "@/song/performance/rhythm-automation";
import { fallbackReason, isFallback } from "@/song/band/drum-source";
import type { PartChoices } from "@/song/band/part-choice";
import { ScreenBoundary } from "@/components/ScreenBoundary";
import { PerformanceMidiSetup, SessionMidiHealth, setSendCues } from "../PerformanceMidiSetup";
import { drumsName, Rc10rSetupCard, transferText } from "../Rc10rSetupCard";
import { SongReadinessList } from "../SongReadinessList";
import { Rc10rPedalPanel } from "../Rc10rPedalPanel";
import { Rc10rReadDialog } from "../Rc10rReadDialog";
import { RhythmTransferStatus } from "../RhythmTransferStatus";
import { RhythmAutomationSetup } from "../RhythmAutomationSetup";
import { RigTable } from "../RigTable";
import type { PerformanceView as ViewName } from "../PerformanceViews";
import type { PerformanceSong } from "./use-performance-song";
import type { PerformanceCues } from "./use-performance-cues";
import type { PerformanceLive } from "./use-performance-session";

const RC10R_ID = "boss-rc10r";
const NO_RESULTS: BenchResult[] = [];

export interface MidiViewProps {
  session: PerformanceSession;
  source: PerformanceSong["source"];
  songKey: string;
  songTitle: string;
  songs: readonly LibrarySong[];
  playing: boolean;
  playlistPlaying: boolean;
  /** The song's saved options, read again after each settings write. */
  cueOptions: Record<string, unknown>;
  pedalSettings: PerformanceSong["pedalSettings"];
  chart: string;
  onSaveChart: (chart: string) => void;
  sections: Section[];
  bpm: number;
  beats: number;
  beatsPerBar: number;
  firstBeat: number;
  clickEnabled: boolean;
  drumsChoice: PartChoices["drums"];
  drums: PerformanceCues["drums"];
  onPartChoice: (patch: Partial<PartChoices>) => void;
  cues: PerformanceCues["parsed"]["cues"];
  hasCues: boolean;
  hasRhythmCues: boolean;
  clock: PerformanceLive["clock"];
  tempoOnStart: boolean;
  timecodeEnabled: boolean;
  outputConnected: boolean;
  outputName: string;
  armed: boolean;
  rigTempo: PerformanceSong["rigTempo"];
  songRigTempo: PerformanceSong["songRigTempo"];
  onRigTempo: (value: PerformanceSong["songRigTempo"]) => void;
  midiFile: MidiFileOption | null;
  onMidiFile: (file: MidiFileOption | null) => void;
  timecodeOffset: string;
  onTimecodeOffset: (value: string) => void;
  onView: (view: ViewName) => void;
}

export const MidiView = memo(function MidiView(props: MidiViewProps) {
  const { session, source, songKey: key, songs, playing, playlistPlaying, cueOptions, pedalSettings, chart, onSaveChart: saveChart } = props;
  const { sections: sectionList, drumsChoice, drums, hasRhythmCues, outputConnected, outputName, armed, songRigTempo, onRigTempo: saveRigTempo } = props;
  const rhythmControls = rhythmControlOverrides(pedalSettings);
  const pedalReading = useRc10rPedalReading((state) => state.saved);
  const [readPedalOpen, setReadPedalOpen] = useState(false);
  const transfer = rhythmTransferStatus(readSettings(key), (cueOptions.rhythmAutomation as { memory?: number } | undefined)?.memory ?? 1);
  // Spec 198: the RC-10R cards only matter when the pedal is in My rig, the song has RC-10R cues, or the song chose pedal drums.
  const rc10rRelevant = pedalSettings.owned.includes(RC10R_ID) || hasRhythmCues || drumsChoice === "pedal" || drumsChoice === "both";
  const activeRoute = useOutputSettings((s) => s.activeRoute);
  // Spec 222: the newest RC-10R bench result, against the cues as the bench would see them now. RC-10R cues are named by their own
  // rhythm automation, so the sheet needs no pedal list here. The song's own cues are read, not the session's: those leave the RC-10R out
  // while the fallback drums play, as with Send cues off, and the test still stands then.
  const benchResults = useBenchResults((s) => s.bySong[key] ?? NO_RESULTS);
  const sessionSections = useSession(session, (s) => s.sections);
  const sessionBpm = useSession(session, (s) => s.bpm);
  const bench = useMemo(() => {
    if (!benchResults.length) return null;
    const { sheet } = buildCueSheet({
      song: props.songTitle, bpm: sessionBpm, beatsPerBar: props.beatsPerBar, firstBeatSec: props.firstBeat, clock: false,
      clockFollowsBeats: false, cues: props.cues, sections: sessionSections, pedals: [],
    });
    return rc10rBenchLine(benchResults, sheet);
  }, [benchResults, props.cues, sessionSections, sessionBpm, props.songTitle, props.beatsPerBar, props.firstBeat]);
  const readiness = songReadiness({
    route: activeRoute,
    hasCues: props.hasCues,
    clock: props.clock,
    tempoOnStart: props.tempoOnStart,
    timecode: props.timecodeEnabled,
    outputConnected,
    outputName,
    armed,
    rc10r: {
      relevant: rc10rRelevant,
      notUsed: drumsChoice !== "pedal" && drumsChoice !== "both",
      plays: drums.plays === "pedal" ? "RC-10R" : drumsName(drumsChoice, drums),
      fallback: isFallback(drumsChoice, drums),
      transferConfirmed: transfer === "Transfer confirmed",
      transferText: transferText(transfer),
    },
  });

  return (
    <ScreenBoundary name="Performance MIDI">
      <SongReadinessList
        {...readiness}
        onAction={(action) => {
          if (action === "connect") void session.connectMidi();
          else if (action === "send") setSendCues(session, true);
          else if (action === "outputs") props.onView("setup");
          else document.getElementById("rc10r-rig-settings")?.scrollIntoView({ block: "start" });
        }}
      />
      <SessionMidiHealth
        clickEnabled={props.clickEnabled}
        session={session}
        firstBeat={props.firstBeat}
        pedalDrumsChosen={drumsChoice === "pedal"}
        rigTempo={props.rigTempo}
      />
      <div id="rc10r-rig-settings" hidden={!rc10rRelevant}>
        <Rc10rSetupCard
          state={{
            hasCues: hasRhythmCues,
            transfer,
            outputName: outputConnected ? outputName : "",
            armed,
            choice: drumsChoice,
            drums,
            fallbackWhy: fallbackReason(drums, outputConnected),
            bench,
            pedal: {
              readAt: pedalReading?.readAt ?? null,
              checks: rc10rSettingChecks(
                pedalReading,
                songRc10rExpectations(
                  [(cueOptions.rhythmAutomation as { controls?: Partial<RhythmControls> } | undefined)?.controls, rhythmControls],
                  props.cues,
                ),
              ),
            },
            dynamics: RHYTHM_DYNAMICS_CONTROLS.flatMap(({ key, setting }) =>
              props.cues.some((cue) => cue.managed === "rhythm" && cue.label?.startsWith(key === "break" ? "RC-10R: Rhythm break" : "RC-10R: Rhythm level"))
                ? [{ label: setting, cc: rhythmControls[key] }]
                : [],
            ),
          }}
          onChoosePedalDrums={() => props.onPartChoice({ drums: "pedal" })}
          onEnableMidi={() => void session.connectMidi()}
          onChooseOutput={() => document.querySelector<HTMLElement>('[aria-label="MIDI output"]')?.focus()}
          onSendCues={() => setSendCues(session, true)}
          onReadPedal={() => setReadPedalOpen(true)}
        >
          {source && (
            <RhythmAutomationSetup
              key={key}
              current={{
                key,
                title: source.name.replace(/\.[^.]+$/, ""),
                duration: pcmMemoryShape(source.audio).frames / source.audio.sampleRate,
                settings: { ...readSettings(key), "": chart },
              }}
              locked={playing || playlistPlaying}
              onSaveChart={saveChart}
            />
          )}
          {source && !!(cueOptions.rhythmAutomation || cueOptions.rhythmExport || cueOptions.rhythmTransfer) && (
            <RhythmTransferStatus songKey={key} locked={playing || !!playlistPlaying} />
          )}
        </Rc10rSetupCard>
        <Rc10rPedalPanel
          songs={songs}
          onRead={() => setReadPedalOpen(true)}
          onAddLoop={
            source
              ? async (file) => {
                  await useSong.getState().addTracks([file], { playing });
                }
              : undefined
          }
          locked={playing || !!playlistPlaying}
        />
        {readPedalOpen && <Rc10rReadDialog onClose={() => setReadPedalOpen(false)} />}
      </div>
      {source && (
        <fieldset aria-label="Rig tempo for this song" disabled={playing || !!playlistPlaying} className="flex flex-wrap gap-4 py-3 text-sm">
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={!!songRigTempo} onChange={(event) => saveRigTempo(event.target.checked ? { enabled: true } : null)} />
            Use My rig tempo for this song
          </label>
          {songRigTempo && (
            <>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={songRigTempo.noClock === true}
                  onChange={(event) => saveRigTempo({ ...songRigTempo, noClock: event.target.checked ? true : undefined })}
                />
                No clock for this song
              </label>
              {pedalSettings.owned.includes(TIMELINE_ID) && (
                <label className="flex items-center gap-2">
                  TimeLine division
                  <select
                    aria-label="TimeLine division"
                    className="rounded border border-seam bg-background p-1"
                    value={songRigTempo.timelineDivision ?? ""}
                    onChange={(event) =>
                      saveRigTempo({ ...songRigTempo, timelineDivision: event.target.value === "" ? undefined : Number(event.target.value) })
                    }
                  >
                    <option value="">Use preset division</option>
                    {TIMELINE_DIVISIONS.map((label, i) => (
                      <option key={label} value={i}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </>
          )}
        </fieldset>
      )}
      {source && (
        <RigTable
          value={cueOptions.rig}
          chart={chart}
          sections={sectionList}
          bpm={props.bpm}
          beats={props.beats}
          duration={pcmMemoryShape(source.audio).frames / source.audio.sampleRate}
          memory={(cueOptions.rhythmAutomation as { memory?: number } | undefined)?.memory}
          locked={playing || !!playlistPlaying}
          soloValue={cueOptions.rigSolo}
          onSaveSolo={(rigSolo) => setSetting(key, ":options", JSON.stringify({ ...readOptions(key, {}), rigSolo }))}
          onSave={(rig, nextChart) => {
            setSetting(key, ":options", JSON.stringify({ ...readOptions(key, {}), rig }));
            if (nextChart !== chart) saveChart(nextChart);
          }}
        />
      )}
      <PerformanceMidiSetup
        session={session}
        songKey={key}
        chart={chart}
        onSaveChart={saveChart}
        onShowChart={() => props.onView("lyrics")}
        midiFile={props.midiFile}
        onMidiFile={props.onMidiFile}
        timecodeOffset={props.timecodeOffset}
        onTimecodeOffset={props.onTimecodeOffset}
        cueSheetSong={{ title: props.songTitle, beatsPerBar: props.beatsPerBar, firstBeatSec: props.firstBeat, cues: props.cues }}
      />
    </ScreenBoundary>
  );
});
