import { describe, expect, it } from "vitest";
import { emptyShowLog, type ShowEvent, type ShowLogData } from "./show-log";
import { loadRunDraft, runEntries, runKey, runSheet, runVerdict, saveRunDraft, type RunSheetInput } from "./run-sheet";

const log = (events: ShowEvent[], trimmed = 0): ShowLogData => ({ ...emptyShowLog(0), salt: "abcdefgh12345678", events, trimmed });
let clock = 0;
const at = (kind: ShowEvent["kind"], fields: Partial<ShowEvent> = {}): ShowEvent => ({ t: (clock += 1000), kind, ...fields });
const song = (n: number): ShowEvent[] => [at("song", { song: `S00000${n}` }), at("play"), at("stop")];
const clean = (n: number) => Object.fromEntries(Array.from({ length: n }, (_, i) => [i + 1, "clean" as const]));
const input = (patch: Partial<RunSheetInput> = {}): RunSheetInput => ({ evidence: "pedal", expectedSongs: 2, observations: clean(2), platform: "darwin", ...patch });

describe("release run sheet", () => {
  it("passes a full run only with every song played, stopped, fault-free and heard clean", () => {
    const data = log([at("start", { build: "0.9.70" }), ...song(1), ...song(2)]);
    expect(runVerdict(data, input())).toEqual({ result: "pass", reasons: [] });
    const text = runSheet(data, input());
    expect(text).toContain("Result: PASS");
    expect(text).toContain("Build: 0.9.70");
    expect(text).toContain("Evidence: Real audio and the real pedal");
    expect(text).toContain("1. +00:02.0  S000001: played and stopped; heard clean");
  });

  it("never passes on missing evidence", () => {
    const data = log([at("start"), ...song(1), ...song(2)]);
    expect(runVerdict(data, input({ evidence: null })).result).toBe("incomplete");
    expect(runVerdict(data, input({ observations: { 1: "clean" } })).reasons).toEqual(["Song 2 (S000002) is not marked clean or not after listening."]);
    expect(runVerdict(data, input({ expectedSongs: 6 })).reasons[0]).toBe("2 of 6 songs loaded since the app started.");
    const unrun = log([at("start"), ...song(1), at("song", { song: "S000002" })]);
    expect(runVerdict(unrun, input()).reasons).toContain("Song 2 (S000002) never played.");
    const flooded = log([at("start"), ...song(1), at("gap", { count: 12 }), ...song(2)]);
    expect(runVerdict(flooded, input())).toEqual({ result: "incomplete", reasons: ["Song 1 (S000001): 12 events not recorded."] });
    const trimmed = log([...song(1), ...song(2)], 40);
    expect(runVerdict(trimmed, input()).reasons[0]).toContain("dropped its earliest events");
  });

  it("fails on a fault in the log or a problem the performer heard, naming the song", () => {
    const lostCue = log([at("start"), ...song(1), at("song", { song: "S000002" }), at("play"), at("midi-dropped", { count: 1 }), at("stop")]);
    const verdict = runVerdict(lostCue, input());
    expect(verdict.result).toBe("fail");
    expect(verdict.reasons).toEqual(["Song 2 (S000002): 1 late MIDI command not sent."]);
    const heard = runVerdict(log([at("start"), ...song(1), ...song(2)]), input({ observations: { 1: "clean", 2: "problem" } }));
    expect(heard).toEqual({ result: "fail", reasons: ["Song 2 (S000002): you heard a problem."] });
    const action = log([at("start"), ...song(1), at("action", { action: "song.next", applied: false }), ...song(2)]);
    expect(runVerdict(action, input()).reasons[0]).toMatch(/^Song 1 \(S000001\): .* did not apply\.$/);
  });

  it("starts the run again after the app restarts, and lists late MIDI without failing", () => {
    const data = log([at("start"), ...song(1), at("restored"), at("start"), ...song(2), at("midi-late", { count: 3, ms: 40 })]);
    const entries = runEntries(data);
    expect(entries.map((e) => e.song)).toEqual(["S000002"]);
    expect(entries[0].late).toBe(3);
    expect(runVerdict(data, input({ expectedSongs: 1, observations: { 1: "clean" } })).result).toBe("pass");
    expect(runSheet(data, input({ expectedSongs: 1, observations: { 1: "clean" } }))).toContain("3 MIDI late but sent");
  });

  it("says a pass without the pedal does not stand for it", () => {
    const data = log([at("start"), ...song(1), ...song(2)]);
    expect(runSheet(data, input({ evidence: "simulator" }))).toContain("This pass does not stand for the real pedal");
    expect(runSheet(data, input())).not.toContain("does not stand for");
  });
});

describe("run drafts", () => {
  const at100 = (events: ShowLogData["events"]): ShowLogData => ({ version: 1, salt: "s", started: 100, events, trimmed: 0 });

  it("names the run by the log and its last start", () => {
    expect(runKey(at100([]))).toBe("100:none");
    expect(runKey(at100([{ t: 5, kind: "start" }, { t: 9, kind: "play" }, { t: 20, kind: "start" }]))).toBe("100:20");
  });

  it("gives back the draft of the same run only, without anything malformed", () => {
    localStorage.clear();
    saveRunDraft("100:20", { evidence: "audio", expectedSongs: 3, observations: { 1: "clean", 2: "problem" } });
    expect(loadRunDraft("100:20")).toEqual({ evidence: "audio", expectedSongs: 3, observations: { 1: "clean", 2: "problem" } });
    expect(loadRunDraft("100:21")).toBeNull();
    localStorage.setItem("vltn.run-sheet-draft.v1", JSON.stringify({ key: "k", evidence: "guess", expectedSongs: 500, observations: { 0: "clean", 2: "maybe", 3: "clean" } }));
    expect(loadRunDraft("k")).toEqual({ evidence: null, expectedSongs: 6, observations: { 3: "clean" } });
    localStorage.setItem("vltn.run-sheet-draft.v1", "not json");
    expect(loadRunDraft("k")).toBeNull();
  });
});

describe("audio that stopped (spec 213)", () => {
  it("fails the run and names the song", () => {
    const data = log([at("start"), ...song(1), at("song", { song: "S000002" }), at("play"), at("audio-stopped"), at("stop")]);
    const verdict = runVerdict(data, input());
    expect(verdict.result).toBe("fail");
    expect(verdict.reasons.join(" ")).toContain("the audio stopped");
  });
});
