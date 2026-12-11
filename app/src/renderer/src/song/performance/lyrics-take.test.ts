import { describe, expect, it } from "vitest";
import { takeReport } from "./lyrics-take";
import { timedStatus } from "./lyrics-jobs";
import type { TimedWord } from "./lyrics-align";

/** Heard words, one every 0.5 s from `start`, in the order given. */
function sing(start: number, text: string): TimedWord[] {
  return text.split(" ").map((word, i) => ({ text: word, start: start + i * 0.5, end: start + i * 0.5 + 0.4 }));
}

const lyrics = [
  "Walking down the empty road",
  "Counting every light I know",
  "",
  "Hold me now before I go",
  "Every word you never said",
  "Turning over in my head",
];

describe("takeReport", () => {
  it("finds a skipped line, a repeated line and words that are not in the lyrics", () => {
    // The take sings the verse, skips "Every word you never said", sings the last chorus line twice and ad-libs at the end.
    const heard = [
      ...sing(1, "walking down the empty road"),
      ...sing(5, "counting every light i know"),
      ...sing(10, "hold me now before i go"),
      ...sing(15, "turning over in my head"),
      ...sing(19, "turning over in my head"),
      ...sing(24, "oh yeah come on everybody"),
    ];
    const report = takeReport(lyrics, heard);
    expect(report.notSung).toEqual([4]);
    expect(report.extra).toHaveLength(2);
    expect(report.extra[0].repeats).toBe("Turning over in my head");
    expect(report.extra[0].start).toBeGreaterThanOrEqual(15);
    expect(report.extra[1]).toEqual({ start: 24, end: 26.4, words: "oh yeah come on everybody" });
  });

  it("does not call a misheard line skipped when words were heard where it belongs", () => {
    const heard = [...sing(1, "walking down the empty road"), ...sing(5, "cow tin hemp wee pie"), ...sing(10, "hold me now before i go")];
    const report = takeReport(lyrics.slice(0, 4), heard);
    expect(report.notSung).toEqual([]);
    // The five unmatched words sit where "Counting every light I know" belongs, so they are that line misheard, not extra singing.
    expect(report.extra).toEqual([]);
  });

  it("marks nothing when the transcript heard too little to judge the take", () => {
    const report = takeReport(lyrics, sing(1, "walking down the empty road"));
    expect(report.notSung).toEqual([]);
  });

  it("splits extra words at a long pause and ignores short ad-libs", () => {
    const heard = [
      ...sing(1, "walking down the empty road"),
      ...sing(4, "yeah yeah"),
      ...sing(8, "uh huh"),
      ...sing(12, "counting every light i know"),
    ];
    // Four unmatched words, but a 2.6 s pause splits them into two runs of two.
    expect(takeReport(lyrics.slice(0, 2), heard).extra).toEqual([]);
  });

  it("counts a line at the end that the take never reaches as not sung", () => {
    const heard = [
      ...sing(1, "walking down the empty road"),
      ...sing(5, "counting every light i know"),
      ...sing(10, "hold me now before i go"),
      ...sing(15, "every word you never said"),
    ];
    expect(takeReport(lyrics, heard).notSung).toEqual([5]);
  });
});

describe("timedStatus", () => {
  it("says which lines were left out and where the recording sings other words", () => {
    const status = timedStatus({
      placed: 0,
      aligned: 4,
      notSung: 1,
      extra: [
        { start: 83.4, words: "turning over in my head", repeats: "Turning over in my head" },
        { start: 160, words: "oh yeah come on everybody let's hear you sing it loud tonight" },
      ],
    });
    expect(status).toBe(
      "Lyrics timed to the vocals. 4 lines placed by their sound. 1 line seems not to be sung in this recording; it stays in your lyrics, marked “not sung”. " +
        "The recording also sings words that are not in your lyrics: 1:23 (“Turning over in my head” again), 2:40 (“oh yeah come on everybody let's hear…”). They were not added.",
    );
  });

  it("names three passages and counts the rest", () => {
    const extra = [10, 20, 30, 40, 50].map((start) => ({ start, words: "la la la la" }));
    expect(timedStatus({ placed: 2, extra })).toContain("0:30 (“la la la la”) and 2 more. They were not added.");
  });
});
