import { rigTempoCues, type RigTempoPlan } from "./rig-tempo";
import { managedChartSpan } from "./managed-chart";
import { RIG_MARKERS } from "./rig";
import { parseChart, type Cue } from "./chart";
import { splitCues } from "./midi-destinations";
import type { MidiMacro } from "./midi-macros";
import { decodeMidiFile, smfCues, type MidiFileOption } from "./smf";
import { currentRhythmChart, rhythmSongOptions, type RhythmControls } from "./rhythm-automation";

export interface SongCues {
  /** The chart's cues and the MIDI file's messages, in time order. Empty when the song cannot play. */
  cues: Cue[];
  /** The cues named for another output than the main one (spec 229), apart so nothing that serves the main output sees them. */
  routed: Cue[];
  /** Why the song cannot play: a malformed chart, macro or file. Empty when it can. */
  error: string;
  /** Which part failed, so a check can say “Chart cannot play” or “MIDI file cannot play”. */
  part: "chart" | "midi-file" | "";
}

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

/**
 * The cues a song plays: its chart, with its macros, and its MIDI file, merged by time. A malformed chart, macro or file gives an error
 * and no cues, so Play is blocked with that message rather than failing during playback.
 */
export function songCues(
  chart: string,
  macros: readonly MidiMacro[],
  midiFile: MidiFileOption | null,
  current?: { duration: number; settings: Record<string, string>; rhythmControls?: Partial<RhythmControls>; rigTempo?: RigTempoPlan | null },
): SongCues {
  let chartCues: Cue[];
  try {
    const effective = current
      ? currentRhythmChart({ key: "", title: "", ...current, settings: { ...current.settings, "": chart } }, current.rhythmControls)
      : chart;
    chartCues = parseChart(effective, macros);
    const enabled =
      current && (rhythmSongOptions({ key: "", title: "", ...current }).rhythmAutomation as { followSong?: boolean } | undefined)?.followSong === true;
    if (enabled && effective.includes("// RC-10R automatic rhythm: begin")) {
      const lines = effective.split(/\r?\n/);
      const begin = lines.indexOf("// RC-10R automatic rhythm: begin");
      const end = lines.indexOf("// RC-10R automatic rhythm: end");
      chartCues = chartCues.map((cue) => {
        const line = cue.source?.line ?? cue.line?.index ?? -1;
        return line > begin && line < end ? { ...cue, managed: "rhythm" } : cue;
      });
    }
    let rig: ReturnType<typeof managedChartSpan> = null;
    try { rig = managedChartSpan(effective, RIG_MARKERS); } catch { /* Keep the performer’s edited chart playable. */ }
    if (rig) {
      const { begin, end } = rig;
      chartCues = chartCues.map((cue) => {
        const line = cue.source?.line ?? cue.line?.index ?? -1;
        return line > begin && line < end ? { ...cue, rig: true } : cue;
      });
    }
  } catch (e) {
    return { cues: [], routed: [], error: message(e), part: "chart" };
  }
  const { main, routed } = splitCues(chartCues);
  chartCues = rigTempoCues(main, current?.rigTempo ?? null);
  if (!midiFile) return { cues: chartCues, routed, error: "", part: "" };
  try {
    const fileCues = smfCues(decodeMidiFile(midiFile));
    return { cues: [...chartCues, ...fileCues].sort((a, b) => a.time - b.time), routed, error: "", part: "" };
  } catch (e) {
    return { cues: [], routed: [], error: `${midiFile.name}: ${message(e)}`, part: "midi-file" };
  }
}
