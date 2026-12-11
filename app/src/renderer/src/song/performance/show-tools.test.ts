import { expect, it } from "vitest";
import type { LibrarySong, Playlist } from "@shared/song-library";
import { previewCueRows } from "@/song/performance/cue-sheet";
import { controlSetup, parseControlSetup } from "./control-setups";
import { defaultBindings } from "./bindings";
import { parseChart } from "./chart";
import { setSheet } from "./set-sheet";
import { SONG_TRIGGER_DEFAULTS } from "./song-triggers";

it("exports repeated entries, trim and speed, set headings and holds", () => {
  const song: LibrarySong = {
    id: "one", title: "=A \"quoted\" song", artist: "Band", sourceName: "", duration: 140, audio: [],
    settings: { ":options": JSON.stringify({ trimStart: 10, trimEnd: 110, speed: 1.25, endBehaviour: "stop" }) }, updated: "",
  };
  const playlist: Playlist = {
    id: "set", name: "Gig", songs: ["one", "one", "missing"],
    sets: [{ id: "second", name: "Second", start: 1 }], overrides: [null, { autoplay: false, endBehaviour: "loop" }, null],
  };
  const sheet = setSheet(playlist, [song]);
  expect(sheet.text).toContain("3 entries · 2:40");
  expect(sheet.text).toContain("Second · 1:20");
  expect(sheet.text).toContain("Wait for Play, Loop at end");
  expect(sheet.text).toContain("3. Missing song");
  expect(sheet.text).toContain("Stop at end");
  expect(sheet.csv).toContain(`"2","Second","'=A ""quoted"" song","Band","1:20","1:20"`);
});

it("snapshots portable controls and strips physical ports and remembered arming", () => {
  const current = {
    bindings: defaultBindings(), macros: [{ code: "LEAD", label: "Lead", commands: ["pc 1 5"] }],
    songTriggers: SONG_TRIGGER_DEFAULTS, tempoOnStart: true, tempoChannel: 12, timecode: { enabled: false, fps: 25 as const },
    output: { id: "usb", name: "Pedal", transport: "system" }, sendCues: { on: true, outputId: "usb" },
  };
  const setup = controlSetup("  Rehearsal ", current);
  expect(setup.name).toBe("Rehearsal");
  expect(setup.settings).not.toHaveProperty("output");
  expect(setup.settings).not.toHaveProperty("sendCues");
  expect(parseControlSetup(JSON.parse(JSON.stringify(setup)))).toEqual(setup);
  expect(() => parseControlSetup({ ...setup, settings: { ...setup.settings, macros: [{ code: "LEAD", label: "Lead", commands: ["$LEAD"] }] } })).toThrow(/itself/);
  expect(() => parseControlSetup({ ...setup, settings: { ...setup.settings, tempoChannel: 17 } })).toThrow(/invalid/);
});

it("expands section cues and macro bytes for inspection without sending them", () => {
  const macros = [{ code: "GTR", label: "Guitar", commands: ["pc 3 5", "cc 3 20 127"] }];
  const parsed = parseChart("{midi@load:pc 3 1}\n[00:01] {midi:cc 3 10 12}\n{midi@section Chorus: $GTR}", macros);
  const rows = previewCueRows(parsed, [{ name: "Chorus 2", start: 9 }], 2, 18);
  expect(rows.map(({ when, bytes }) => [when, bytes])).toEqual([
    ["On load", "C2 01"], ["1.000 s", "B2 0A 0C"], ["9.000 s", "C2 05"], ["9.000 s", "B2 14 7F"],
  ]);
  expect(rows[1].status).toBe("Outside trim");
});
