import { describe, expect, it } from "vitest";
import {
  beatF,
  boundaryF,
  chordAccuracy,
  chordLabel,
  keyRelation,
  lyricLineError,
  parseKeyName,
  tempoRelation,
  wordErrorRate,
} from "./eval-metrics";

const key = (text: string) => parseKeyName(text)!;

describe("keyRelation", () => {
  it("names the relation of the estimate to the truth", () => {
    expect(keyRelation(key("F# minor"), key("F# minor"))).toBe("correct");
    expect(keyRelation(key("F# minor"), key("A major"))).toBe("relative");
    expect(keyRelation(key("A major"), key("F# minor"))).toBe("relative");
    expect(keyRelation(key("F# minor"), key("F# major"))).toBe("parallel");
    expect(keyRelation(key("A minor"), key("E minor"))).toBe("fifth");
    expect(keyRelation(key("A minor"), key("D minor"))).toBe("wrong");
  });

  it("reads flats and sharps as the same pitch", () => {
    expect(keyRelation(key("Gb major"), key("F# major"))).toBe("correct");
    expect(parseKeyName("H minor")).toBeNull();
  });
});

describe("tempoRelation", () => {
  it("accepts 4% and names the metrical level", () => {
    expect(tempoRelation(80, 82)).toBe("correct");
    expect(tempoRelation(80, 84)).toBe("wrong");
    expect(tempoRelation(60, 120)).toBe("double");
    expect(tempoRelation(120, 60)).toBe("half");
    expect(tempoRelation(60, 180)).toBe("triple");
  });
});

describe("beatF", () => {
  it("matches within 70 ms, one to one", () => {
    expect(beatF([1, 2, 3, 4], [1.05, 2.06, 3, 4])).toBe(1);
    expect(beatF([1, 2, 3, 4], [1.1, 2, 3, 4])).toBeCloseTo(0.75);
    // Two estimates near one beat: only one matches, so precision drops.
    expect(beatF([1, 2], [1, 1.02, 2])).toBeCloseTo(0.8);
    expect(beatF([], [])).toBe(1);
    expect(beatF([1], [])).toBe(0);
  });
});

describe("chords", () => {
  it("labels chords under each measure", () => {
    expect(chordLabel("F#5", "root")).toBe("6");
    expect(chordLabel("F#5", "majmin")).toBeNull();
    expect(chordLabel("C#m7", "majmin")).toBe("1:min");
    expect(chordLabel("C#m7", "sevenths")).toBe("1:min7");
    expect(chordLabel("G7", "sevenths")).toBe("7:7");
    expect(chordLabel("D/F#", "majmin")).toBe("2:maj");
    expect(chordLabel("Bdim", "sevenths")).toBeNull();
    expect(chordLabel("N", "root")).toBeNull();
  });

  it("weights by duration and leaves unscored reference chords out", () => {
    const reference = [
      { time: 0, name: "Am" },
      { time: 2, name: "C" },
      { time: 4, name: "E5" },
    ];
    const estimated = [
      { time: 0, name: "Am" },
      { time: 3, name: "C" },
      { time: 4, name: "Em" },
    ];
    // Am right for 2 s, C right for 1 of 2 s; the E5 span has no major/minor label.
    expect(chordAccuracy(reference, estimated, 6, "majmin")).toBeCloseTo(3 / 4);
    // By root the E5 span counts and Em has the same root.
    expect(chordAccuracy(reference, estimated, 6, "root")).toBeCloseTo(5 / 6);
    // Sevenths: Cmaj7 is not C.
    expect(chordAccuracy([{ time: 0, name: "Cmaj7" }], [{ time: 0, name: "C" }], 4, "sevenths")).toBe(0);
    expect(chordAccuracy([{ time: 0, name: "Cmaj7" }], [{ time: 0, name: "C" }], 4, "majmin")).toBe(1);
    expect(chordAccuracy([{ time: 0, name: "N" }], [], 4, "majmin")).toBeNull();
  });
});

describe("boundaryF", () => {
  it("ignores the first section start and scores the rest within the window", () => {
    expect(boundaryF([0, 12, 33], [0.5, 12.3, 34], 0.5)).toBeCloseTo(0.5);
    expect(boundaryF([0, 12, 33], [0.5, 12.3, 34], 3)).toBe(1);
  });
});

describe("lyrics", () => {
  it("takes the median start error of lines paired in order by their words", () => {
    const reference = [
      { time: 10, text: "Can you hear the words you speak" },
      { time: 14, text: "Rubbish running from your mouth" },
      { time: 18, text: "Can you hear the words you speak" },
    ];
    const estimated = [
      { time: 10.2, text: "can you hear the words you speak" },
      { time: 15, text: "Rubbish, running from your mouth!" },
      { time: 18.4, text: "Can you hear the words you speak" },
    ];
    expect(lyricLineError(reference, estimated)).toBeCloseTo(0.4);
    expect(lyricLineError(reference, [])).toBeNull();
  });

  it("counts word edits over the reference words", () => {
    expect(wordErrorRate("can you hear the words", "can you hear the words")).toBe(0);
    expect(wordErrorRate("can you hear the words", "can you here words")).toBeCloseTo(2 / 5);
    expect(wordErrorRate("", "")).toBe(0);
  });
});
