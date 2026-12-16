// The band job passes on which sections inferred their hi-hat (spec 252). The transcription is replaced so the test needs no drum stem.
import { expect, it, vi } from "vitest";
import { DEFAULT_BAND_SETTINGS, planSections } from "./arrangement";
import { parseChordName, type ChordAtBeat } from "./harmony";
import { runBandJob, type BandRequest } from "./band-job";
import { CLOSED_HAT, DRUM_PITCHES, KICK, SNARE } from "./note";
import type { BassSample, DrumLayer, SampleSet } from "./samples";

vi.mock("./drum-transcribe", async (actual) => ({
  ...(await actual<typeof import("./drum-transcribe")>()),
  transcribeDrums: () => [{
    confidence: 0.4,
    groove: [{ step: 0, pitch: KICK, velocity: 110 }, { step: 4, pitch: SNARE, velocity: 110 }, { step: 0, pitch: CLOSED_HAT, velocity: 80 }],
    fills: [],
    turnarounds: [],
    voices: { kick: 1, backbeat: 1, hats: 0.2 },
    hats: "beats",
  }],
}));
vi.mock("./level", async (actual) => ({ ...(await actual<typeof import("./level")>()), loudnessOf: () => -10 }));

const RATE = 44100;
const SECONDS = 8;
const constant = (value: number, length: number) => ({ sampleRate: RATE, channels: [new Float32Array(length).fill(value), new Float32Array(length).fill(value)] });

it("reports the inferred hi-hat of a learned section", () => {
  const drums = new Map<number, DrumLayer[]>();
  for (const pitch of DRUM_PITCHES) drums.set(pitch, [{ velocity: [1, 127], nominal: 100, transpose: 0, takes: [constant(0.1, RATE / 4)] }]);
  const bass: BassSample[] = [36, 48, 60].map((root) => ({ root, layer: "p", velocity: [1, 127], audio: constant(0.1, RATE) }));
  const samples: SampleSet = { drums, bass };
  const beats = Array.from({ length: SECONDS * 2 }, (_, i) => i * 0.5);
  const chord = parseChordName("C");
  const harmony: ChordAtBeat[] = beats.map((time, beat) => ({ beat, time, chord }));
  const settings = { ...DEFAULT_BAND_SETTINGS, drumPattern: "original" as const };
  const request: BandRequest = {
    grid: { beatsPerBar: 4, beats, downbeat: 0, bpm: 120, steady: { bpm: 120, firstBeat: 0 } },
    harmony,
    keys: [],
    plans: planSections([], SECONDS, settings),
    settings,
    seed: 7,
    lengthFrames: SECONDS * RATE,
    parts: { drums: true, bass: false },
    sampleUrls: {},
    originals: { drums: constant(0.2, SECONDS * RATE) },
  };
  expect(runBandJob(request, samples).learnedDrums).toEqual([{ start: 0, confidence: 0.4, learned: true, hats: "beats" }]);
});
