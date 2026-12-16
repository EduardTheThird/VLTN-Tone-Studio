import { expect, it } from "vitest";
import type { Cue } from "./chart";
import { buildCueSheet, coverageText, previewCueRows } from "./cue-sheet";

const cue = (time: number, messages: number[][], extra: Partial<Cue> = {}): Cue => ({ time, text: "cue", messages, ...extra });

const input = (cues: Cue[]) => ({
  song: "Burn", bpm: 150, beatsPerBar: 4, firstBeatSec: 0.42, clock: true, clockFollowsBeats: false, cues,
  sections: [{ name: "Chorus", start: 30 }],
  pedals: [{ name: "GP-180", channel: 1 }, { name: "TimeLine", channel: 1 }, { name: "RC-10R", channel: 2 }, { name: "SY-200", channel: 4 }],
});

it("writes timed messages in song order and names the pedal on each channel", () => {
  const { sheet, skipped } = buildCueSheet(input([
    cue(12, [[0xc3, 7]], { label: "Lead synth" }),
    cue(0, [[0xb1, 80, 127]], { managed: "rhythm", label: "RHY START" }),
    cue(0, [[0xc0, 4]], { trigger: "load" }),
    cue(5, [[0xc0, 2]]),
    cue(0, [[0xb3, 20, 0]], { trigger: "section", section: { name: "Chorus" } as Cue["section"] }),
  ]));
  expect(skipped).toBe(0);
  expect(sheet).toMatchObject({ format: "cue-sheet-v1", song: "Burn", bpm: 150, beatsPerBar: 4, firstBeatSec: 0.42, clock: { on: true, follows: "tempo" } });
  expect(sheet.messages.map(({ atSec, device }) => [atSec, device])).toEqual([[0, "RC-10R"], [5, null], [12, "SY-200"], [30, "SY-200"]]);
  expect(sheet.messages[0]).toEqual({ atSec: 0, bytes: [0xb1, 80, 127], label: "RHY START", device: "RC-10R" });
});

it("leaves out malformed messages and says how many", () => {
  const { sheet, skipped } = buildCueSheet(input([cue(1, [[0xb1, 80], [0x90, 200, 1], [0xf0, 0x41, 0xf7], [0xc1, 3]])]));
  expect(skipped).toBe(2);
  expect(sheet.messages.map(({ bytes }) => bytes)).toEqual([[0xf0, 0x41, 0xf7], [0xc1, 3]]);
});

it("lists trigger cues first in the preview and marks cues outside the trim", () => {
  const rows = previewCueRows([cue(50, [[0xc0, 1]]), cue(0, [[0xc0, 2]], { trigger: "play" }), cue(2, [[0xc0, 3]])], [], 5, 40);
  expect(rows.map(({ when, status }) => [when, status])).toEqual([["On play/resume", ""], ["2.000 s", "Outside trim"], ["50.000 s", "Outside trim"]]);
});

it("stops at the bench's message limit", () => {
  const many = Array.from({ length: 5003 }, (_, i) => cue(i / 10, [[0xc1, i % 128]]));
  const { sheet, skipped } = buildCueSheet(input(many));
  expect(sheet.messages).toHaveLength(5000);
  expect(skipped).toBe(3);
});

it("lists what the sheet leaves out beside its messages (spec 221)", () => {
  const { sheet } = buildCueSheet(input([
    cue(0, [[0xc0, 4], [0xb0, 1, 2]], { trigger: "load" }),
    cue(0, [[0xc0, 5]], { trigger: "play" }),
    cue(0, [[0xb3, 20, 0]], { trigger: "section", section: { name: "Bridge" } as Cue["section"] }),
    cue(2, [[0xc0, 2], [0xc5, 1], [0x90, 200, 1], [0xf0, 0x41, 0xf7]]),
  ]));
  expect(sheet.coverage).toEqual({
    timed: 3, lifecycle: { load: 2, play: 1 }, unplaced: 1, malformed: 1, capped: 0, ambiguous: 2, tempo: "steady",
  });
  expect(coverageText(sheet.coverage)).toBe(
    "Not in the sheet: 3 trigger messages (On load, On play/resume), 1 section cue message with no matching section, 1 malformed message. " +
    "2 messages are on a shared or unknown channel, so no device is named.",
  );
});

it("counts messages over the limit apart from malformed ones, and marks a beat-following song as a steady tempo test only", () => {
  const many = Array.from({ length: 5002 }, (_, i) => cue(i / 10, [[0xc1, i % 128]]));
  const { sheet } = buildCueSheet({ ...input([...many, cue(1, [[0x90, 200, 1]])]), clockFollowsBeats: true });
  expect(sheet.coverage).toMatchObject({ timed: 5000, malformed: 1, capped: 2, ambiguous: 0, tempo: "beats" });
  expect(coverageText(sheet.coverage)).toBe(
    "Not in the sheet: 1 malformed message, 2 messages over the bench's limit. The song follows its recorded beats, so a bench replay at a steady tempo is a steady tempo test only.",
  );
});

it("says nothing is left out when the sheet carries every message", () => {
  const { sheet } = buildCueSheet(input([cue(1, [[0xc1, 1]])]));
  expect(coverageText(sheet.coverage)).toBe("");
});
