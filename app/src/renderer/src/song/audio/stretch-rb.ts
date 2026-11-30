// Speed changes with Rubber Band's finer engine (R3), offline (spec 187). One pass does the speed and the pitch together, and the output
// is exactly `stretchedLength` frames on song time, so SoundTouch's start-up delay and drift calibration (stretch.ts) are not needed.
// Rubber Band places each transient by its own analysis of the whole stem, so drum hits stay single and held chords do not warble the way
// WSOLA makes them. Pure apart from the engine instance passed in, so the worker and the tests share it.
// Licence: Rubber Band is GPL v2 or later (source headers); the app is GPL-3.0.

import type { RubberBandInterface } from "rubberband-wasm";
import { clampCents, clampRate, clampSemitones, pitchRatio } from "../performance/speed";
import { processChannels } from "../stems/transpose-core";
import type { PcmAudio } from "../types";
import { stretchedLength, type StretchSettings } from "./stretch";

/** Renders one stem at `settings` with Rubber Band. Mono stays mono; stereo channels are analysed together so the image stays put. */
export function stretchPcmRubberBand(rb: RubberBandInterface, pcm: PcmAudio, settings: StretchSettings): PcmAudio {
  const rate = clampRate(settings.rate);
  const frames = pcm.channels[0]?.length ?? 0;
  const length = stretchedLength(frames, rate);
  const pitchScale = pitchRatio(clampSemitones(settings.semitones), clampCents(settings.cents));
  const channels = processChannels(rb, pcm.channels, pcm.sampleRate, { timeRatio: 1 / rate, pitchScale, length });
  return { sampleRate: pcm.sampleRate, channels };
}
