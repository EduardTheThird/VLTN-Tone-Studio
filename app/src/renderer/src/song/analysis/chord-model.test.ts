import { describe, expect, it } from "vitest";
import {
  CLASS_STATES,
  chordModelFeatures,
  chordModelFrames,
  FEATURE_MEAN,
  FEATURE_STD,
  MIN_STATE_PROBABILITY,
  MODEL_CLASSES,
  MODEL_FRAME_SECONDS,
  MODEL_FRAMES,
  spanStateLogs,
} from "./chord-model";
import { CHORD_STATES, chordNameOf, N_STATE } from "./chord-templates";
import { CQT_BINS, CQT_RATE } from "./cqt";

const nameOfClass = (c: number) => chordNameOf(CHORD_STATES[CLASS_STATES[c]], null);

describe("CLASS_STATES", () => {
  it("reads the model's classes as the app's chords", () => {
    // Class = root × 14 + quality, with the qualities min, maj, dim, aug, min6, maj6, min7, minmaj7, maj7, 7, dim7, hdim7, sus2, sus4.
    expect(nameOfClass(0)).toBe("Cm");
    expect(nameOfClass(9 * 14 + 1)).toBe("A");
    expect(nameOfClass(7 * 14 + 9)).toBe("G7");
    expect(nameOfClass(2 * 14 + 6)).toBe("Dm7");
    expect(nameOfClass(5 * 14 + 8)).toBe("Fmaj7");
    expect(nameOfClass(4 * 14 + 13)).toBe("Esus4");
    // Sixths and the rarer sevenths are read as their triads.
    expect(nameOfClass(9 * 14 + 4)).toBe("Am");
    expect(nameOfClass(11 * 14 + 11)).toBe("Bdim");
    expect(CLASS_STATES[168]).toBe(N_STATE);
    expect(CLASS_STATES[169]).toBe(N_STATE);
    expect(CLASS_STATES.every((state) => state >= 0)).toBe(true);
  });
});

describe("chordModelFeatures", () => {
  it("makes the spectrum in ten-second pieces and pads it to whole windows", () => {
    const audio = new Float32Array(CQT_RATE * 25);
    const { frames, data } = chordModelFeatures(audio, CQT_RATE);
    // Two full pieces of 108 frames, and 1 + ⌊110250 / 2048⌋ for the last five seconds.
    expect(frames).toBe(108 + 108 + 54);
    expect(data.length).toBe(3 * MODEL_FRAMES * CQT_BINS);
    // Silence is the log floor, scaled; the padding is zero.
    expect(data[0]).toBeCloseTo((Math.log(1e-6) - FEATURE_MEAN) / FEATURE_STD, 4);
    expect(data[frames * CQT_BINS]).toBe(0);
  });

  it("resamples other rates first", () => {
    expect(chordModelFeatures(new Float32Array(44100 * 2), 44100).frames).toBe(1 + Math.floor((CQT_RATE * 2) / 2048));
  });
});

describe("chordModelFrames", () => {
  it("runs each window and keeps the frames that hold audio", async () => {
    const windows: number[] = [];
    const run = async (feature: Float32Array) => {
      windows.push(feature.length);
      return new Float32Array(MODEL_FRAMES * MODEL_CLASSES).fill(windows.length);
    };
    const logs = await chordModelFrames({ frames: 150, data: new Float32Array(2 * MODEL_FRAMES * CQT_BINS) }, run);
    expect(windows).toEqual([MODEL_FRAMES * CQT_BINS, MODEL_FRAMES * CQT_BINS]);
    expect(logs.length).toBe(150 * MODEL_CLASSES);
    expect(logs[107 * MODEL_CLASSES]).toBe(1);
    expect(logs[108 * MODEL_CLASSES]).toBe(2);
  });
});

describe("spanStateLogs", () => {
  /** Frames that are sure of one class each. */
  function sure(classes: number[]): Float32Array {
    const logs = new Float32Array(classes.length * MODEL_CLASSES).fill(-30);
    classes.forEach((c, t) => (logs[t * MODEL_CLASSES + c] = 0));
    return logs;
  }
  const A = 9 * 14 + 1;
  const Asus4 = 9 * 14 + 13;
  const stateOf = (name: string) => CHORD_STATES.findIndex((state) => chordNameOf(state, null) === name);

  it("averages the frames inside each span, by chord", () => {
    // Frames 0–9 are A, 10–19 are A sus4. A span over frames 5 to 14 is half and half.
    const logs = sure([...Array(10).fill(A), ...Array(10).fill(Asus4)]);
    const [row] = spanStateLogs(logs, [{ start: 5 * MODEL_FRAME_SECONDS, end: 15 * MODEL_FRAME_SECONDS }]);
    expect(Math.exp(row[stateOf("A")])).toBeCloseTo(0.5, 5);
    expect(Math.exp(row[stateOf("Asus4")])).toBeCloseTo(0.5, 5);
    expect(Math.exp(row[stateOf("A5")])).toBeCloseTo(MIN_STATE_PROBABILITY, 8);
  });

  it("sums the model's classes that are one chord here, and reads a span shorter than a frame at its nearest frame", () => {
    const Am = 9 * 14;
    const Am6 = 9 * 14 + 4;
    const logs = sure([Am, Am6, A]);
    const [both, short] = spanStateLogs(logs, [
      { start: 0, end: 2 * MODEL_FRAME_SECONDS },
      { start: 2 * MODEL_FRAME_SECONDS + 0.001, end: 2 * MODEL_FRAME_SECONDS + 0.01 },
    ]);
    expect(Math.exp(both[stateOf("Am")])).toBeCloseTo(1, 5);
    expect(Math.exp(short[stateOf("A")])).toBeCloseTo(1, 5);
  });
});
