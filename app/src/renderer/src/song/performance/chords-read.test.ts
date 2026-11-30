import { describe, expect, it } from "vitest";
import { readChords } from "./chords-read";
import { detectChords } from "./chords";
import { MODEL_CLASSES, MODEL_FRAMES } from "../analysis/chord-model";

const channel = Float32Array.from({ length: 16000 }, (_, i) =>
  [261.6256, 329.6276, 391.9954].reduce((sum, hz) => sum + 0.15 * Math.sin((2 * Math.PI * hz * i) / 8000), 0),
);
const input = { harmony: { sampleRate: 8000, channels: [channel] }, bass: null, beats: [0, 0.5, 1, 1.5], key: "C major" };

describe("readChords", () => {
  it("reads the chords with the model when it loads", async () => {
    // A model that is sure of C major (root 0, quality maj) on every frame.
    const run = async () => {
      const logs = new Float32Array(MODEL_FRAMES * MODEL_CLASSES).fill(-30);
      for (let t = 0; t < MODEL_FRAMES; t++) logs[t * MODEL_CLASSES + 1] = 0;
      return logs;
    };
    const reading = await readChords(input, async () => run);
    expect(reading.detector).toBe("model");
    expect(reading.chords.map((chord) => chord.name)).toEqual(["C"]);
  });

  it("falls back to the templates, and says why, when the model cannot load", async () => {
    const reading = await readChords(input, () => Promise.reject(new Error("no model")));
    expect(reading).toEqual({ chords: detectChords(input), detector: "templates", modelError: "no model" });
  });
});
