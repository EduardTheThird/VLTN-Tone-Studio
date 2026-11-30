// @vitest-environment node
// Runs the bundled chord model itself, with the Node build of the same runtime, on a played chord progression.
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { detectChordsWithModel, withPowerChord } from "./chords";
import { MODEL_FRAMES, type RunChordWindow } from "../analysis/chord-model";
import { CHORD_STATES, chordNameOf } from "../analysis/chord-templates";
import { CQT_BINS } from "../analysis/cqt";

const MODEL = join(dirname(fileURLToPath(import.meta.url)), "../analysis/models/btc_large_voca.onnx");

async function nodeModel(): Promise<RunChordWindow | null> {
  const ort = await import("onnxruntime-node").catch(() => null);
  if (!ort) return null;
  const session = await ort.InferenceSession.create(MODEL);
  return async (feature) => {
    const out = await session.run({ feature: new ort.Tensor("float32", feature, [1, MODEL_FRAMES, CQT_BINS]) });
    return out.log_probs.data as Float32Array;
  };
}

const RATE = 22050;
const midiHz = (note: number) => 440 * Math.pow(2, (note - 69) / 12);

/** Strummed chords, four seconds each: every note a plucked string with six harmonics. */
function strum(chords: number[][]): Float32Array {
  const seconds = 4;
  const audio = new Float32Array(chords.length * seconds * RATE);
  chords.forEach((notes, c) => {
    for (let strike = 0; strike < seconds * 2; strike++) {
      const from = (c * seconds + strike * 0.5) * RATE;
      for (let i = 0; i < 0.5 * RATE; i++) {
        const t = i / RATE;
        let sample = 0;
        for (const note of notes) {
          for (let h = 1; h <= 6; h++) sample += (Math.sin(2 * Math.PI * midiHz(note) * h * t) / h) * Math.exp(-t * (2 + h));
        }
        audio[from + i] = 0.05 * sample;
      }
    }
  });
  return audio;
}

describe("detectChordsWithModel", () => {
  it("names a strummed progression, and a power chord, with the bundled model", async () => {
    const run = await nodeModel();
    if (!run) return;
    // A (A2 E3 A3 C#4 E4), D (D3 A3 D4 F#4), E minor (E2 B2 E3 G3 B3 E4), G (G2 B2 D3 G3 B3 G4), and A5 (A2 E3 A3).
    const audio = strum([
      [45, 52, 57, 61, 64],
      [50, 57, 62, 66],
      [40, 47, 52, 55, 59, 64],
      [43, 47, 50, 55, 59, 67],
      [45, 52, 57],
    ]);
    const beats = Array.from({ length: 40 }, (_, i) => i * 0.5);
    const chords = await detectChordsWithModel({ harmony: { sampleRate: RATE, channels: [audio] }, bass: null, beats, key: null }, run);
    const at = (time: number) => [...chords].reverse().find((chord) => chord.time <= time)?.name;
    expect([at(2), at(6), at(10), at(14), at(18)]).toEqual(["A", "D", "Em", "G", "A5"]);
  }, 60_000);
});

describe("withPowerChord", () => {
  const stateOf = (name: string) => CHORD_STATES.findIndex((state) => chordNameOf(state, null) === name);
  const chroma = (weights: Record<number, number>) => Float64Array.from({ length: 12 }, (_, i) => weights[i] ?? 0);

  it("names a major or minor chord whose third is barely there a power chord", () => {
    // Measured on strummed A5 chords, clean and distorted.
    expect(withPowerChord(stateOf("A"), chroma({ 9: 0.44, 1: 0.05, 4: 0.38 }))).toBe(stateOf("A5"));
    expect(withPowerChord(stateOf("Am"), chroma({ 9: 0.38, 0: 0.02, 1: 0.09, 4: 0.35 }))).toBe(stateOf("A5"));
  });

  it("keeps an open chord's single third, and leaves other chord types alone", () => {
    // Measured on a strummed open A (A E A C# E).
    expect(withPowerChord(stateOf("A"), chroma({ 9: 0.28, 1: 0.18, 4: 0.35 }))).toBe(stateOf("A"));
    expect(withPowerChord(stateOf("Am"), chroma({ 9: 0.3, 0: 0.15, 4: 0.3 }))).toBe(stateOf("Am"));
    expect(withPowerChord(stateOf("A7"), chroma({ 9: 1, 4: 0.9 }))).toBe(stateOf("A7"));
  });
});
