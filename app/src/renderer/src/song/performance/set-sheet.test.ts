import { expect, it } from "vitest";
import type { LibrarySong, Playlist } from "@shared/song-library";
import { emergencyStrip, setSheet, unpluggedLine } from "./set-sheet";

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

it("prints the plan for finishing on the instrument, with the key, capo and track pitch, and says when an entry has none (spec 232)", () => {
  const song: LibrarySong = {
    id: "one", title: "Song", artist: "Band", sourceName: "one.flac", duration: 180, audio: [], updated: "", key: "A minor",
    settings: { ":options": JSON.stringify({ capo: 2, semitones: -1 }) },
  };
  const plain: LibrarySong = { ...song, id: "two", title: "Other", key: undefined, settings: {} };
  const playlist: Playlist = { id: "show", name: "Friday", songs: ["one", "two", "gone"],
    overrides: [{ unplugged: { chord: " Am ", phrase: "intro  riff", patch: "Clean A2", count: "4 bars", ending: "ring out" } }, null, null] };
  const strip = emergencyStrip(playlist, [song, plain]);
  expect(strip).toContain("1. Song [A minor · capo 2 · track pitch -1]  Hold Am · Repeat intro riff · Patch Clean A2 · Count 4 bars · End ring out");
  expect(strip).toContain("2. Other  No plan saved.");
  expect(strip).toContain("3. Missing song  No plan saved.");
  expect(strip).not.toMatch(/start (a|another|the) (track|rhythm|backing)/i);
  const sheet = setSheet(playlist, [song, plain]);
  expect(sheet.text).toContain("   If the playback stops: Hold Am · Repeat intro riff");
  expect(sheet.csv.split("\n")[0]).toContain("If the playback stops");
  expect(unpluggedLine({ unplugged: { ending: "stop" } })).toBe("End stop");
  expect(unpluggedLine(null)).toBe("");
});
