// The open song's MIDI cues and which drums play. Both are memoised on plain values: the session compares its inputs by identity, so a
// new object each render would restart its scheduler.
import { useMemo, useState } from "react";
import { pcmMemoryShape } from "@/song/audio/playback-pcm";
import { songCues } from "@/song/performance/song-cues";
import { carriedInto } from "@/song/performance/session";
import { readOptions, readSettings } from "@/song/performance/settings";
import { currentRhythmAutomation } from "@/song/performance/rhythm-automation";
import { cuesForDrums, isFallback, resolveDrums, withResolvedDrums } from "@/song/band/drum-source";
import { hasPedalRhythm } from "@/song/performance/rhythm-runtime";
import { usePedalDrumsCheck } from "@/song/performance/pedal-drums-check";
import { partKeysOf, pedalFallbackOf } from "@/song/band/part-choice";
import type { PerformanceSong } from "./use-performance-song";
import type { SongValues } from "./use-song-values";
import type { PerformanceMixState } from "./use-performance-mix";

export function usePerformanceCues(song: PerformanceSong, values: SongValues, { partChoice }: PerformanceMixState) {
  const { key, source, cueOptions, midiConfig, rhythmControls, rigTempo, library, queued, tracks, stems } = song;
  const { bpm, beats, firstBeat, sectionList, chart, midiFile, timecodeOffset } = values;
  // Mixer and display edits must not restart an armed scheduler. Only dependencies of the automatic rhythm change its cues.
  const rhythmCueSignature = JSON.stringify(
    cueOptions.rhythmAutomation
      ? [
          cueOptions.rhythmAutomation,
          cueOptions.rhythmExport,
          (cueOptions.band as { marks?: unknown; sections?: unknown } | undefined)?.marks,
          (cueOptions.band as { sections?: unknown } | undefined)?.sections,
          (cueOptions.bandNotes as { detectedStops?: unknown } | undefined)?.detectedStops,
          cueOptions.beatGrid,
          cueOptions.trimStart,
          cueOptions.trimEnd,
          (cueOptions.analysis as { silence?: unknown } | undefined)?.silence,
          cueOptions.endBehaviour,
          bpm,
          beats,
          firstBeat,
          sectionList,
          rhythmControls,
        ]
      : null,
  );
  const parsed = useMemo(() => {
    const settings = {
      ...readSettings(key),
      ":bpm": String(bpm),
      ":options": JSON.stringify({ ...readOptions(key, {}), sections: sectionList, beats, firstBeat }),
    };
    const cued = songCues(chart, midiConfig.macros, midiFile, {
      duration: source ? pcmMemoryShape(source.audio).frames / source.audio.sampleRate : 0,
      settings,
      rhythmControls,
      rigTempo,
    });
    return {
      cues: cued.cues,
      routed: cued.routed,
      error: cued.error,
      rhythmTempo: cued.error
        ? null
        : (currentRhythmAutomation({ key, title: "", duration: source ? pcmMemoryShape(source.audio).frames / source.audio.sampleRate : 0, settings })?.draft
            .bpm ?? null),
    };
  }, [chart, midiConfig.macros, midiFile, key, source, rhythmCueSignature, rigTempo]);
  // Which drums play. The pedal plays only when the song has RC-10R cues and the cues are armed. This is decided while stopped and held
  // while playing, so the drum tracks never switch mid-song; the next Play decides again.
  const [heldArmed, setHeldArmed] = useState(() => !!carriedInto(library.midiSession, { queued, playlistPlaying: !!library.playlistPlaying })?.armed);
  const hasRhythmCues = hasPedalRhythm(parsed.cues);
  const drumKeys = partKeysOf(tracks, stems);
  const drumFallback = pedalFallbackOf(partChoice, drumKeys.drums?.generated !== undefined);
  // Spec 214: after the pedal lost its MIDI mid-song it may still be playing, so its fallback stays off until the performer says it is silent.
  // Held like the armed state, so the drums never switch mid-song (see use-performance-session).
  const [pedalUncertain, setHeldUncertain] = useState(() => usePedalDrumsCheck.getState().since !== null);
  const drums = useMemo(
    () => resolveDrums({ choice: partChoice.drums, fallback: drumFallback, hasRhythmCues, armed: heldArmed, pedalUncertain }),
    [partChoice.drums, drumFallback, hasRhythmCues, heldArmed, pedalUncertain],
  );
  const drumsFellBack = isFallback(partChoice.drums, drums);
  // A song on its fallback drums does not send its RC-10R rhythm cues, or the pedal would start its rhythm over the fallback.
  const sessionCues = useMemo(() => cuesForDrums(parsed.cues, partChoice.drums, drums), [parsed.cues, partChoice.drums, drums]);
  const timecode = useMemo(
    () => ({ enabled: midiConfig.timecode.enabled, fps: midiConfig.timecode.fps, offset: timecodeOffset }),
    [midiConfig.timecode.enabled, midiConfig.timecode.fps, timecodeOffset],
  );
  // The choices with the drums replaced by what really plays, for the mix, the mixer's badges and the Band status line.
  const playingChoices = useMemo(() => withResolvedDrums(partChoice, drums), [partChoice, drums]);
  return { parsed, setHeldArmed, setHeldUncertain, hasRhythmCues, drums, drumsFellBack, sessionCues, timecode, playingChoices };
}

export type PerformanceCues = ReturnType<typeof usePerformanceCues>;
