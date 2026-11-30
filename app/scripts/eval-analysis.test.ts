import { describe, expect, it } from "vitest";
import { chartChords, chartLines, findSong, parseTruth, readingOf, scoreSong, truthFromSongMap, type Truth } from "./eval-analysis";

const chart = ["[0:00.00] # Intro", "[0:00.00] [F#m] [C#m] . [A]", "[0:05.00] Can you hear the words you speak", "[0:12.00] [D] [E]"].join("\n");

describe("truth files", () => {
  it("rejects an unknown field, a bad confirmation and a key it cannot read", () => {
    expect(() => parseTruth(JSON.stringify({ title: "Silence", bpm: 80 }), "silence.json")).toThrow("silence.json: unknown field bpm");
    expect(() => parseTruth(JSON.stringify({ title: "Silence", key: { value: "F# minor", confirmedBy: "me" } }), "s.json")).toThrow(/confirmed by/);
    expect(() => parseTruth(JSON.stringify({ title: "Silence", key: { value: "F#m", confirmedBy: "draft" } }), "s.json")).toThrow(/key/);
    expect(parseTruth(JSON.stringify({ title: "Silence", key: { value: "F# minor", confirmedBy: "Eduard" } }), "s.json").title).toBe("Silence");
  });

  it("names a song the library does not have", () => {
    expect(() => findSong([{ title: "Burn" }], { title: "Silence" }, "silence.json")).toThrow('silence.json: no song called "Silence"');
    expect(findSong([{ title: " silence " }], { title: "Silence" }, "silence.json").title).toBe(" silence ");
  });
});

describe("charts", () => {
  it("reads chord lines as bars that run to the next chord line, holding a chord over a dot", () => {
    expect(chartChords(chart, 16)).toEqual([
      { time: 0, name: "F#m" },
      { time: 3, name: "C#m" },
      { time: 9, name: "A" },
      { time: 12, name: "D" },
      { time: 14, name: "E" },
    ]);
  });

  it("keeps only the sung lines", () => {
    expect(chartLines(chart + "\n[0:13.50] [D] Behind brick walls {midi:pc 1 2}")).toEqual([
      { time: 5, text: "Can you hear the words you speak" },
      { time: 13.5, text: "Behind brick walls" },
    ]);
  });

  it("drafts truth from a song map", () => {
    const map = ["---", "songmap: 1", "title: Silence", "key: F# minor", "bpm: 80", "---", "", "## Chart", "", "```chart", chart, "```", ""].join("\n");
    const truth = truthFromSongMap(map)!;
    expect(truth.key).toEqual({ value: "F# minor", confirmedBy: "draft" });
    expect(truth.tempo).toEqual({ value: 80, confirmedBy: "draft" });
    expect(truth.chords?.value[0]).toEqual({ time: 0, name: "F#m" });
    expect(truth.lyrics?.value).toHaveLength(1);
  });
});

describe("scoring", () => {
  const settings = {
    ":bpm": "80",
    ":lyrics": "[0:05.30] Can you hear the words you speak",
    ":options": JSON.stringify({
      analysis: {
        version: 9,
        key: { source: "guitar", estimate: { name: "A major" } },
        tempo: { bpm: 160, firstBeat: 0, steady: true },
        sections: [{ start: 0 }, { start: 12.2 }],
        chords: { source: "guitar", chords: [{ time: 0, name: "F#m", confidence: 1 }] },
      },
      beatGrid: { beatsPerBar: 4, downbeat: 1, beats: [0, 0.75, 1.5, 2.25, 3, 3.75] },
    }),
  };
  const truth: Truth = {
    title: "Silence",
    duration: 16,
    key: { value: "F# minor", confirmedBy: "Eduard" },
    tempo: { value: 80, confirmedBy: "Eduard" },
    sections: { value: [{ start: 0, name: "Intro" }, { start: 12, name: "Verse" }], confirmedBy: "Eduard" },
    chords: { value: chartChords(chart, 16), confirmedBy: "draft" },
    lyrics: { value: [{ time: 5, text: "Can you hear the words you speak" }], confirmedBy: "Eduard" },
  };

  it("reads what the app saved", () => {
    const reading = readingOf(settings);
    expect(reading.key).toBe("A major");
    expect(reading.tempo).toBe(160);
    expect(reading.downbeats).toEqual([0.75, 3.75]);
    expect(reading.lyrics).toEqual([{ time: 5.3, text: "Can you hear the words you speak" }]);
  });

  it("scores confirmed fields and shows a relative key as relative", () => {
    const score = scoreSong(truth, readingOf(settings), false);
    expect(score.key).toBe("relative (A major)");
    expect(score.keyScore).toBe(0.3);
    expect(score.tempo).toBe("double (160)");
    expect(score.sectionF05).toBe(1);
    expect(score.lyricMs).toBe(300);
    expect(score.chordRoot).toBeUndefined();
    expect(scoreSong(truth, readingOf(settings), true).chordRoot).toBeCloseTo(3 / 16);
  });
});
