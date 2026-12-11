import { expect, it } from "vitest";
import type { LibrarySong, Playlist } from "@shared/song-library";
import { setSheet } from "./set-sheet";

it("rolls planned starts past midnight with an intermission and quotes stage notes in CSV", () => {
  const song: LibrarySong = { id: "one", title: "Song", artist: "Band", sourceName: "one.flac", duration: 180, audio: [], settings: {}, updated: "" };
  const playlist: Playlist = { id: "show", name: "Midnight show", times: { crewCall: "22:00", firstSong: "23:58" },
    songs: [song.id, song.id], sets: [{ id: "encore", name: "Encore", start: 1, breakMinutes: 5 }],
    overrides: [null, { autoplay: false, stageNote: '=check "mics"\nHold for lights' }] };
  const report = setSheet(playlist, [song]);
  expect(report.text).toContain("6:00 estimated music time");
  expect(report.text).toContain("23:58:00  1. Song");
  expect(report.text).toContain("00:06:00 (+1d)  2. Song");
  expect(report.csv).toContain(`"Wait for Play","00:06:00 (+1d)","'=check ""mics""\nHold for lights","22:00","5"`);
});
