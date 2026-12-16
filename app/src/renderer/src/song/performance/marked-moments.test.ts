import { beforeEach, describe, expect, it } from "vitest";
import { fixedBeatGrid } from "@/song/band/beat-grid";
import { barWindow, cleanMarks, markSongMoment, markTime, MAX_MARKED_MOMENTS, resetMarkedMomentsForTests, useMarkedMoments } from "./marked-moments";

describe("marked moments", () => {
  beforeEach(() => resetMarkedMomentsForTests());

  it("keeps a mark per song, the newest last, and forgets one", () => {
    const { mark, forget } = useMarkedMoments.getState();
    mark("song-a", 12, 1000);
    mark("song-a", 30, 2000);
    mark("song-b", 5, 3000);
    expect(useMarkedMoments.getState().bySong["song-a"].map((m) => m.at)).toEqual([12, 30]);
    const first = useMarkedMoments.getState().bySong["song-a"][0];
    forget("song-a", first.id);
    expect(useMarkedMoments.getState().bySong["song-a"].map((m) => m.at)).toEqual([30]);
    forget("song-b", useMarkedMoments.getState().bySong["song-b"][0].id);
    expect(useMarkedMoments.getState().bySong["song-b"]).toBeUndefined();
  });

  it("keeps only the newest marks of a song and saves them on this computer", () => {
    for (let i = 0; i < MAX_MARKED_MOMENTS + 3; i++) useMarkedMoments.getState().mark("song-a", i, i);
    const list = useMarkedMoments.getState().bySong["song-a"];
    expect(list).toHaveLength(MAX_MARKED_MOMENTS);
    expect(list[0].at).toBe(3);
    const stored = cleanMarks(JSON.parse(localStorage.getItem("vltn.marked-moments.v1") ?? "{}"));
    expect(stored["song-a"].map((m) => m.at)).toEqual(list.map((m) => m.at));
  });

  it("drops a mark with no song or no time without throwing", () => {
    markSongMoment(undefined, 4);
    markSongMoment("song-a", undefined);
    markSongMoment("song-a", Number.NaN);
    expect(useMarkedMoments.getState().bySong).toEqual({});
    markSongMoment("song-a", 4);
    expect(useMarkedMoments.getState().bySong["song-a"]).toHaveLength(1);
  });

  it("leaves out malformed stored marks", () => {
    expect(cleanMarks(null)).toEqual({});
    expect(cleanMarks([])).toEqual({});
    expect(cleanMarks({
      a: [{ id: "x", at: 1, when: 2 }, { id: "x", at: 3, when: 4 }, { id: "y", at: -1, when: 2 }, { id: "z", at: 2, when: "no" }, null],
      b: "no",
      c: [],
    })).toEqual({ a: [{ id: "x", at: 1, when: 2 }] });
  });
});

describe("barWindow", () => {
  // 120 BPM in 4/4: a bar every 2 s from 0.
  const grid = fixedBeatGrid(120, 0, 4, 60);

  it("runs from two bars before the mark's bar to two bars after it", () => {
    expect(barWindow(grid, 10.3, 60)).toEqual({ start: 6, end: 16 });
    expect(barWindow(grid, 10, 60)).toEqual({ start: 6, end: 16 });
  });

  it("starts at the top of the song for a mark in the first bars or before the first bar", () => {
    expect(barWindow(grid, 1, 60)).toEqual({ start: 0, end: 6 });
    const late = fixedBeatGrid(120, 1.5, 4, 60);
    expect(barWindow(late, 0.7, 60)).toEqual({ start: 0, end: 5.5 });
  });

  it("stays inside the song near the end", () => {
    expect(barWindow(grid, 59, 60)).toEqual({ start: 54, end: 60 });
  });

  it("follows the bar lines of a grid whose tempo changes", () => {
    const beats = [0, 0.5, 1, 1.5, 2, 2.4, 2.8, 3.2, 3.6, 4, 4.4, 4.8, 5.2, 5.6, 6, 6.4, 6.8, 7.2, 7.6, 8];
    const changing = { ...fixedBeatGrid(120, 0, 4, 9), beats, downbeat: 0, barStarts: undefined };
    // Bars start at 0, 2, 3.6, 5.2, 6.8. A mark at 4 is in the third bar.
    expect(barWindow(changing, 4, 9)).toEqual({ start: 0, end: 8.4 });
  });

  it("gives nothing for a grid with no bars", () => {
    expect(barWindow(fixedBeatGrid(0, 0, 4, 60), 10, 60)).toBeNull();
  });
});

describe("markTime", () => {
  it("writes minutes and tenths of a second", () => {
    expect(markTime(0)).toBe("0:00.0");
    expect(markTime(83.46)).toBe("1:23.4");
    expect(markTime(605.05)).toBe("10:05.0");
  });
});
