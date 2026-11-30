import { describe, expect, it } from "vitest";
import { FRAME_SECONDS, applyLineAlignment, forcedAlign, linePieces, lineTokens, logSoftmax, wordsOfPath } from "./lyrics-force-align";

const VOCAB: Record<string, number> = { "<pad>": 0, "|": 1, A: 2, B: 3, L: 4, O: 5, "'": 6, T: 7, N: 8, D: 9 };
const V = 10;

/** Emissions where each frame names its likeliest token: probability 0.9 for it, the rest shared. */
function emissions(sequence: string[]): Float32Array {
  const probs = new Float32Array(sequence.length * V);
  sequence.forEach((token, t) => {
    const id = token === "_" ? 0 : VOCAB[token];
    for (let k = 0; k < V; k++) probs[t * V + k] = Math.log(k === id ? 0.9 : 0.1 / (V - 1));
  });
  return probs;
}

describe("lineTokens", () => {
  it("spells words in upper case, joined by the separator, without unknown characters", () => {
    const line = lineTokens("Lot, 'bad' don’t 42", VOCAB);
    expect(line.words).toEqual(["Lot,", "'bad'", "don’t"]);
    expect(line.ids).toEqual([4, 5, 7, 1, 3, 2, 9, 1, 9, 5, 8, 6, 7]);
    expect(line.word).toEqual([0, 0, 0, -1, 1, 1, 1, -1, 2, 2, 2, 2, 2]);
  });
});

describe("logSoftmax", () => {
  it("normalises each frame", () => {
    const out = logSoftmax(Float32Array.from([1, 2, 3, 0, 0, 0]), 3);
    expect(Math.exp(out[0]) + Math.exp(out[1]) + Math.exp(out[2])).toBeCloseTo(1, 5);
    expect(out[3]).toBeCloseTo(Math.log(1 / 3), 5);
  });
});

describe("forcedAlign", () => {
  it("finds the line between other sounds and gives each word its frames", () => {
    // Noise (O O), then "LOT|BAD" with blanks and a held vowel, then more noise.
    const sequence = ["O", "O", "_", "L", "O", "O", "T", "_", "|", "B", "_", "A", "D", "_", "T", "T"];
    const line = lineTokens("lot bad", VOCAB);
    const path = forcedAlign(emissions(sequence), V, line.ids)!;
    expect(path).not.toBeNull();
    const words = wordsOfPath(line, path);
    expect(words[0].start).toBeCloseTo(3 * FRAME_SECONDS);
    expect(words[0].end).toBeCloseTo(7 * FRAME_SECONDS);
    expect(words[1].start).toBeCloseTo(9 * FRAME_SECONDS);
    expect(words[1].end).toBeCloseTo(13 * FRAME_SECONDS);
    expect(path.score).toBeCloseTo(Math.log(0.9), 5);
  });

  it("needs a blank between a doubled letter and keeps a held letter as one token", () => {
    const line = lineTokens("tool", { ...VOCAB });
    // T O O L with the doubled O split by a blank; the first O is held for two frames.
    const sequence = ["T", "O", "O", "_", "O", "L"];
    const path = forcedAlign(emissions(sequence), V, line.ids)!;
    expect(path.start).toEqual([0, 1, 4, 5]);
    expect(path.end).toEqual([0, 2, 4, 5]);
    // Without the blank there are not enough frames for two Os.
    expect(forcedAlign(emissions(["T", "O", "L"]), V, line.ids)).toBeNull();
  });

  it("scores letters that were not heard low", () => {
    const line = lineTokens("bad", VOCAB);
    const path = forcedAlign(emissions(["O", "O", "T", "T", "O", "N"]), V, line.ids)!;
    expect(path.score).toBeLessThan(-3);
  });
});

describe("line pieces and their times", () => {
  const lines = [
    { time: 10, text: "Can you hear the words", estimated: false },
    { time: 14, text: "Rubbish running", estimated: true },
    { time: 0, text: "", estimated: false },
    { time: 20, text: "I can see", estimated: false },
  ];

  it("reads around each sung line, and between the neighbours of one the transcript did not hear", () => {
    expect(linePieces(lines, 60)).toEqual([
      { line: 0, start: 8, end: 15 },
      { line: 1, start: 10, end: 21 },
      { line: 3, start: 18, end: 43 },
    ]);
  });

  it("uses well-placed aligned times in order and keeps the rest", () => {
    const pieces = linePieces(lines, 60);
    const word = (start: number) => ({ text: "x", start, end: start + 0.3 });
    const out = applyLineAlignment(lines, pieces, [
      { words: [word(2.4)], score: -0.5 },
      { words: [word(5.1)], score: -6 }, // not heard well enough
      { words: [word(1.2)], score: -0.4 },
    ]);
    expect(out.map((line) => [line.time, line.timing])).toEqual([
      [10.4, "aligned"],
      [14, "estimated"],
      [19.2, "heard"],
      [19.2, "aligned"],
    ]);
  });

  it("does not move a line before the one before it", () => {
    const pieces = linePieces(lines, 60);
    const out = applyLineAlignment(lines, pieces, [null, null, { words: [{ text: "x", start: 0, end: 1 }], score: -0.1 }]);
    // 18 s is after 14 s, so it is used.
    expect(out[3].time).toBe(18);
    const early = applyLineAlignment(lines, [{ line: 3, start: 5 }], [{ words: [{ text: "x", start: 0, end: 1 }], score: -0.1 }]);
    expect(early[3]).toMatchObject({ time: 20, timing: "heard" });
  });
});
