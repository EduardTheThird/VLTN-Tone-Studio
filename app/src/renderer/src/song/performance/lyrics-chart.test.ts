import { beforeEach, describe, expect, it } from "vitest";
import {
  chartSourceOf,
  lrcTexts,
  lyricsMadeOf,
  lyricTimings,
  lyricTimingsOf,
  lyricTakesOf,
  markLyricLineChecked,
  repeatedLyricWords,
  setLyricTake,
  shownLyricsFor,
  takeLyrics,
  withLyricsChart,
  lyricsSaveValues,
  markLyricsEdited,
  previousChartOf,
  restoreLyricsChart,
  saveLyricsChart,
} from "./lyrics-chart";
import { clearSettingsCache, getSetting, readOptions, setSetting } from "./settings";

beforeEach(() => {
  localStorage.clear();
  clearSettingsCache();
});

describe("chartSourceOf", () => {
  it("reads the recorded source", () => {
    expect(chartSourceOf({ chartSource: "transcribed" })).toBe("transcribed");
    expect(chartSourceOf({ chartSource: "aligned" })).toBe("aligned");
    expect(chartSourceOf({ chartSource: "user" })).toBe("user");
  });

  it("reads a chart with no recorded source, or an unknown one, as unknown, never as the performer's", () => {
    expect(chartSourceOf({})).toBe("unknown");
    expect(chartSourceOf({ chartSource: "bogus" })).toBe("unknown");
  });
});

describe("lrcTexts", () => {
  it("returns the lines' words in order, keeping section breaks and dropping trailing ones", () => {
    const lrc = "[00:01.00] Hold on\n[00:03.00] \n[00:03.00] I'm coming\n[00:09.00] \nnot a timed line";
    expect(lrcTexts(lrc)).toEqual(["Hold on", "", "I'm coming"]);
  });

  it("is empty for an empty chart", () => {
    expect(lrcTexts("")).toEqual([]);
  });
});

describe("lyricsMadeOf and previousChartOf", () => {
  it("read only well-formed records", () => {
    expect(lyricsMadeOf({ lyricsMade: { model: "small", quality: "fast", language: "auto", at: "x" } })).toMatchObject({ model: "small" });
    expect(lyricsMadeOf({ lyricsMade: { model: 3 } })).toBeNull();
    expect(previousChartOf({ previousChart: { text: "Old", source: "transcribed" } })).toEqual({ text: "Old", source: "transcribed" });
    expect(previousChartOf({ previousChart: { text: "  " } })).toBeNull();
  });
});

describe("lyricsSaveValues", () => {
  it("keeps the replaced chart once, with its source, and records the new source", () => {
    const values = lyricsSaveValues({ shift: 1 }, "[00:01.00] Old", { text: "[00:02.00] New", source: "transcribed" });
    expect(values[":lyrics"]).toBe("[00:02.00] New");
    expect(JSON.parse(values[":options"])).toEqual({ shift: 1, chartSource: "transcribed", previousChart: { text: "[00:01.00] Old", source: "unknown" } });
  });

  it("keeps nothing when there was no chart to replace", () => {
    const options = JSON.parse(lyricsSaveValues({}, "", { text: "[00:02.00] New", source: "transcribed" })[":options"]);
    expect(options.previousChart).toBeUndefined();
  });
});

describe("saving, editing and restoring a chart", () => {
  it("saves the chart with its source and the chart it replaced, and restores that once", () => {
    setSetting("song", ":lyrics", "[00:01.00] Typed by hand");
    saveLyricsChart("song", { text: "[00:02.00] Heard", source: "transcribed", made: { model: "small", quality: "fast", language: "auto", at: "t" } });
    expect(getSetting("song", ":lyrics")).toBe("[00:02.00] Heard");
    const saved = readOptions<Record<string, unknown>>("song", {});
    expect(saved.chartSource).toBe("transcribed");
    expect(saved.previousChart).toEqual({ text: "[00:01.00] Typed by hand", source: "unknown" });

    expect(restoreLyricsChart("song")).toBe(true);
    expect(getSetting("song", ":lyrics")).toBe("[00:01.00] Typed by hand");
    const restored = readOptions<Record<string, unknown>>("song", {});
    expect(restored.chartSource).toBe("unknown");
    expect(restored.previousChart).toBeUndefined();
    expect(restoreLyricsChart("song")).toBe(false);
  });

  it("turns a transcribed or aligned chart into the performer's when it is edited, and leaves a user chart alone", () => {
    saveLyricsChart("song", { text: "[00:02.00] Heard", source: "aligned" });
    markLyricsEdited("song");
    expect(readOptions<Record<string, unknown>>("song", {}).chartSource).toBe("user");
    markLyricsEdited("song");
    expect(readOptions<Record<string, unknown>>("song", {}).chartSource).toBe("user");
  });

  it("records an edit to a chart from before 0.9.2 as the performer's, explicitly", () => {
    setSetting("old", ":lyrics", "[00:02.00] Heard before 0.9.2");
    markLyricsEdited("old");
    expect(readOptions<Record<string, unknown>>("old", {}).chartSource).toBe("user");
  });
});

describe("lyric line timings (spec 189)", () => {
  const chart = "[00:01.00] First line\n[00:04.00] \n[00:05.50] Second line\n[00:09.00] Third line";
  const lines = [
    { text: "First line", timing: "aligned" as const },
    { text: "", timing: "heard" as const },
    { text: "Second line", timing: "estimated" as const },
    { text: "Third line", timing: "heard" as const },
  ];

  it("keys each sung line by its chart line, and gives breaks no mark", () => {
    expect(lyricTimings(chart, lines)).toEqual({
      "[00:01.00] First line": "aligned",
      "[00:05.50] Second line": "estimated",
      "[00:09.00] Third line": "heard",
    });
  });

  it("reads only well-formed marks", () => {
    expect(lyricTimingsOf({ lyricTimings: { a: "estimated", b: "guess", c: 3 } })).toEqual({ a: "estimated" });
    expect(lyricTimingsOf({ lyricTimings: ["estimated"] })).toEqual({});
    expect(lyricTimingsOf({})).toEqual({});
  });

  it("saves the marks with a timed chart, replaces them with the next chart and clears them on restore", () => {
    saveLyricsChart("song", { text: chart, source: "aligned", timings: lyricTimings(chart, lines) });
    expect(Object.keys(lyricTimingsOf(readOptions("song", {})))).toHaveLength(3);
    saveLyricsChart("song", { text: "[00:02.00] Heard", source: "transcribed" });
    expect(lyricTimingsOf(readOptions("song", {}))).toEqual({});
    saveLyricsChart("song", { text: chart, source: "aligned", timings: lyricTimings(chart, lines) });
    expect(restoreLyricsChart("song")).toBe(true);
    expect(readOptions<Record<string, unknown>>("song", {}).lyricTimings).toBeUndefined();
  });

  it("removes one line's mark when it is checked, and leaves the chart text alone", () => {
    saveLyricsChart("song", { text: chart, source: "aligned", timings: lyricTimings(chart, lines) });
    markLyricLineChecked("song", " [00:05.50] Second line ");
    expect(lyricTimingsOf(readOptions("song", {}))).toEqual({ "[00:01.00] First line": "aligned", "[00:09.00] Third line": "heard" });
    expect(getSetting("song", ":lyrics")).toBe(chart);
  });
});

describe("lyrics by occurrence (spec 240)", () => {
  it("reads only sung and skipped marks", () => {
    expect(lyricTakesOf({ lyricTakes: { a: "sung", b: "skipped", c: "maybe" } })).toEqual({ a: "sung", b: "skipped" });
    expect(lyricTakesOf({ lyricTakes: ["skipped"] })).toEqual({});
    expect(lyricTakesOf({})).toEqual({});
  });

  it("marks one occurrence of a repeated line, clears its timing mark, and leaves the chart and the other occurrence alone", () => {
    const chart = "[00:30.00] Hold me now\n[01:30.00] Hold me now";
    setSetting("song", ":lyrics", chart);
    setSetting("song", ":options", JSON.stringify({ lyricTimings: { "[01:30.00] Hold me now": "not-sung", "[00:30.00] Hold me now": "aligned" } }));
    setLyricTake("song", " [01:30.00] Hold me now ", "skipped");
    const options = readOptions<Record<string, unknown>>("song", {});
    expect(lyricTakesOf(options)).toEqual({ "[01:30.00] Hold me now": "skipped" });
    expect(lyricTimingsOf(options)).toEqual({ "[00:30.00] Hold me now": "aligned" });
    expect(getSetting("song", ":lyrics")).toBe(chart);
    expect(takeLyrics(chart, lyricTakesOf(options))).toBe("[00:30.00] Hold me now");

    setLyricTake("song", "[01:30.00] Hold me now", null);
    expect(readOptions<Record<string, unknown>>("song", {}).lyricTakes).toBeUndefined();
  });

  it("keeps every line, breaks and untimed text when nothing is skipped or a line is only sung", () => {
    const chart = "[00:01.00] One\n[00:02.00] \nnot timed\n[00:03.00] Two";
    expect(takeLyrics(chart, {})).toBe(chart);
    expect(takeLyrics(chart, { "[00:03.00] Two": "sung" })).toBe(chart);
    expect(takeLyrics(chart, { "[00:03.00] Two": "skipped" })).toBe("[00:01.00] One\n[00:02.00] \nnot timed");
  });

  it("shows the whole chart when the report is for an older chart", () => {
    expect(shownLyricsFor("[00:01.00] A\n[00:02.00] B", { from: "[00:01.00] A\n[00:02.00] B", shown: "[00:01.00] A" })).toBe("[00:01.00] A");
    expect(shownLyricsFor("[00:01.00] A\n[00:02.00] C", { from: "[00:01.00] A\n[00:02.00] B", shown: "[00:01.00] A" })).toBe("[00:01.00] A\n[00:02.00] C");
    expect(shownLyricsFor("[00:01.00] A", null)).toBe("[00:01.00] A");
  });

  it("finds the lines the chart sings more than once, whatever their case or punctuation", () => {
    const repeated = repeatedLyricWords([{ text: "Hold me, now!" }, { text: "hold me now" }, { text: "Once only" }, { text: "" }, { text: "" }]);
    expect([...repeated]).toEqual(["hold me now"]);
  });

  it("drops the marks when a new chart is saved or the old one restored, since they belong to the old lines", () => {
    expect(withLyricsChart({ lyricTakes: { a: "skipped" } }, null, { source: "transcribed" }).lyricTakes).toBeUndefined();
    setSetting("song", ":lyrics", "[00:01.00] New");
    setSetting("song", ":options", JSON.stringify({ previousChart: { text: "[00:01.00] Old", source: "user" }, lyricTakes: { "[00:01.00] New": "skipped" } }));
    expect(restoreLyricsChart("song")).toBe(true);
    expect(readOptions<Record<string, unknown>>("song", {}).lyricTakes).toBeUndefined();
  });
});
