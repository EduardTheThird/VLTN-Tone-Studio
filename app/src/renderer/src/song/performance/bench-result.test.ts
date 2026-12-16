import { createHash } from "node:crypto";
import { afterEach, expect, it } from "vitest";
import {
  BENCH_RESULT_FORMAT, benchResultId, checkBenchResult, countsText, cueDigestOf, matchBenchResult, MAX_BENCH_RESULTS, parseBenchResult,
  rc10rBenchLine, resetBenchResultsForTests, resultCounts, settingsDigestOf, supersedingResult, useBenchResults, type BenchResult,
} from "./bench-result";
import type { CueSheetMessage } from "./cue-sheet";

afterEach(resetBenchResultsForTests);

const message = (atSec: number, bytes: number[], device: string | null = "RC-10R"): CueSheetMessage => ({ atSec, bytes, label: "", device });
const sheet = (messages: CueSheetMessage[], bpm = 120) => ({ bpm, beatsPerBar: 4, firstBeatSec: 0.5, messages });
const song = [
  message(0, [0xc1, 4]),
  message(0.5, [0xb1, 80, 127]),
  message(2.5, [0xb1, 82, 127]),
  message(4.5, [0xb0, 7, 100], "GP-180"),
  message(6.5, [0xb1, 83, 127]),
];

/** A result file as the Workbench writes it, with its digests worked out the same way. */
async function file(over: Partial<BenchResult> = {}, results: BenchResult["events"][number]["result"][] = ["pass", "fail", "not observed"]) {
  const base: Omit<BenchResult, "cueDigest" | "settingsDigest"> = {
    song: "Insomnia", name: "Replay: Insomnia", recordedAt: "2026-12-16T10:00:00.000Z", transport: "USB MIDI", sync: "USB", firmware: "1.02",
    output: "RC-10R", controlChannel: 2,
    test: { filter: { device: "RC-10R" }, offsetBars: 0, speed: 1, clock: true, sendStart: false, allowPhraseRecall: false },
    tempo: { bpm: 120, beatsPerBar: 4, firstBeatSec: 0.5 }, covered: { fromSec: 0, toSec: 6.5 },
    events: [
      { atSec: 0.5, bytes: [0xb1, 80, 127], result: results[0], detail: null },
      { atSec: 2.5, bytes: [0xb1, 82, 127], result: results[1], detail: results[1] === "fail" ? "late" : null },
      { atSec: 6.5, bytes: [0xb1, 83, 127], result: results[2], detail: null },
    ],
    ...over,
  };
  const result = { ...base, cueDigest: await cueDigestOf(base), settingsDigest: await settingsDigestOf(base.test) } as BenchResult;
  return { result, text: JSON.stringify({ format: BENCH_RESULT_FORMAT, ...result }) };
}

it("recomputes the Workbench's digests from the file, byte for byte (spec 222)", async () => {
  const { result } = await file();
  const cues = JSON.stringify({ bpm: 120, beatsPerBar: 4, firstBeatSec: 0.5, events: [[0.5, [0xb1, 80, 127]], [2.5, [0xb1, 82, 127]], [6.5, [0xb1, 83, 127]]] });
  expect(result.cueDigest).toBe(createHash("sha256").update(cues).digest("hex"));
  expect(result.settingsDigest).toBe(createHash("sha256").update(JSON.stringify([null, "RC-10R", 0, 1, true, false, false])).digest("hex"));
});

it("opens a result file and refuses other files, bad limits and a file edited after export", async () => {
  const { text, result } = await file();
  expect(await parseBenchResult(text)).toEqual(result);
  await expect(parseBenchResult("not json")).rejects.toThrow(/rc10r-bench-result-v1/);
  await expect(parseBenchResult(JSON.stringify({ format: "cue-sheet-v1" }))).rejects.toThrow(/exported by RC-10R Workbench/);
  const raw = JSON.parse(text);
  await expect(parseBenchResult(JSON.stringify({ ...raw, events: [{ ...raw.events[0], bytes: [0xb1, 80, 300] }] }))).rejects.toThrow(/Cue 1/);
  await expect(parseBenchResult(JSON.stringify({ ...raw, test: { ...raw.test, speed: 2 } }))).rejects.toThrow(/replay settings/);
  await expect(parseBenchResult(JSON.stringify({ ...raw, transport: "Bluetooth" }))).rejects.toThrow(/transport/);
  await expect(parseBenchResult(JSON.stringify({ ...raw, events: Array.from({ length: 5001 }, () => raw.events[0]) }))).rejects.toThrow(/up to 5000/);
  // The digests link a result to the cues it tested. A cue's bytes edited by hand no longer match them.
  const edited = { ...raw, events: [{ ...raw.events[0], bytes: [0xb1, 81, 127] }, ...raw.events.slice(1)] };
  await expect(parseBenchResult(JSON.stringify(edited))).rejects.toThrow(/changed after it was exported/);
  expect(() => checkBenchResult({ ...raw, extra: "kept?" })).not.toThrow();
  expect("extra" in checkBenchResult({ ...raw, extra: "kept?" })).toBe(false);
});

it("matches only the cues the bench would replay with the same settings, and names what changed", async () => {
  const { result } = await file();
  expect(matchBenchResult(result, sheet(song))).toEqual({ matches: true });
  // A change to a GP-180 cue is outside the test.
  expect(matchBenchResult(result, sheet(song.map((m) => (m.device === "GP-180" ? { ...m, bytes: [0xb0, 7, 90] } : m)))).matches).toBe(true);
  // A changed CC is one cue gone and one new.
  const changedCc = song.map((m) => (m.atSec === 2.5 ? { ...m, bytes: [0xb1, 84, 127] } : m));
  expect(matchBenchResult(result, sheet(changedCc))).toEqual({
    matches: false, reason: "1 tested cue is no longer in the song and 1 cue is new or changed since the test",
  });
  expect(matchBenchResult(result, sheet([...song, message(8, [0xb1, 82, 127])]))).toEqual({ matches: false, reason: "1 cue is new or changed since the test" });
  expect(matchBenchResult(result, sheet(song, 124))).toEqual({ matches: false, reason: "the song's tempo or first beat changed since the test" });
  // Phrase recall was held back on the bench, so the song's phrase Program Change is not part of the test.
  const recall = await file({ test: { ...result.test, allowPhraseRecall: true } });
  expect(matchBenchResult(recall.result, sheet(song)).matches).toBe(false);
});

it("a partial replay from a later bar covers only that range, and a channel test follows the channel", async () => {
  const later = await file({ covered: { fromSec: 2.5, toSec: 6.5 }, test: { filter: { device: "rc-10r" }, offsetBars: 1, speed: 0.75, clock: false, sendStart: false, allowPhraseRecall: false },
    events: [{ atSec: 2.5, bytes: [0xb1, 82, 127], result: "pass", detail: null }, { atSec: 6.5, bytes: [0xb1, 83, 127], result: "not observed", detail: "not sent" }] });
  expect(matchBenchResult(later.result, sheet(song))).toEqual({ matches: true });
  expect(countsText(later.result)).toBe("1 of 2 cues passed, 1 not observed");
  const byChannel = await file({ test: { ...later.result.test, filter: { channel: 1 }, offsetBars: 0 }, covered: { fromSec: 0, toSec: 4.5 },
    events: [{ atSec: 4.5, bytes: [0xb0, 7, 100], result: "pass", detail: null }] });
  expect(matchBenchResult(byChannel.result, sheet(song))).toEqual({ matches: true });
});

it("keeps a USB and a through-rig run of the same cues apart, and a newer run of the same test replaces the older", async () => {
  const usb = (await file()).result;
  const trs = (await file({ transport: "TRS MIDI", output: "GP-180 MIDI out" })).result;
  const store = useBenchResults.getState();
  expect(store.add("song-a", usb)).toBe("added");
  expect(store.add("song-a", trs)).toBe("added");
  expect(useBenchResults.getState().bySong["song-a"]).toHaveLength(2);
  expect(benchResultId(usb)).not.toBe(benchResultId(trs));
  expect(store.add("song-a", usb)).toBe("kept");
  const rerun = (await file({ recordedAt: "2026-12-17T09:00:00.000Z" }, ["pass", "pass", "pass"])).result;
  expect(benchResultId(rerun)).toBe(benchResultId(usb));
  expect(store.add("song-a", rerun)).toBe("replaced");
  expect(useBenchResults.getState().bySong["song-a"].map((r) => resultCounts(r).pass)).toEqual([1, 3]);
  expect(useBenchResults.getState().add("song-a", usb)).toBe("kept");
  useBenchResults.getState().forget("song-a", benchResultId(trs));
  useBenchResults.getState().forget("song-a", benchResultId(rerun));
  expect(useBenchResults.getState().bySong["song-a"]).toBeUndefined();
  for (let day = 1; day <= MAX_BENCH_RESULTS + 2; day++) {
    useBenchResults.getState().add("song-b", (await file({ output: `port ${day}`, recordedAt: `2026-11-${String(day).padStart(2, "0")}T10:00:00.000Z` })).result);
  }
  expect(useBenchResults.getState().bySong["song-b"]).toHaveLength(MAX_BENCH_RESULTS);
  expect(useBenchResults.getState().bySong["song-b"][0].output).toBe("port 3");
});

it("the RC-10R checklist line is ok only when the newest RC-10R result still matches and every cue passed", async () => {
  const mixed = (await file()).result;
  const passed = (await file({ recordedAt: "2026-12-17T09:00:00.000Z" }, ["pass", "pass", "pass"])).result;
  expect(rc10rBenchLine([], sheet(song))).toBeNull();
  expect(rc10rBenchLine([mixed], sheet(song))).toEqual({ ok: false, text: "Bench test on 16 Dec 2026, USB MIDI: 1 of 3 cues passed, 1 failed, 1 not observed" });
  expect(rc10rBenchLine([mixed, passed], sheet(song))).toEqual({ ok: true, text: "Bench test on 17 Dec 2026, USB MIDI: all 3 cues passed" });
  const changed = song.map((m) => (m.atSec === 6.5 ? { ...m, atSec: 7 } : m));
  expect(rc10rBenchLine([passed], sheet(changed))).toEqual({
    ok: false,
    text: "Bench test no longer matches this song's cues (tested 17 Dec 2026, USB MIDI): 1 tested cue is no longer in the song and 1 cue is new or changed since the test",
  });
  const channelOnly = (await file({ test: { ...passed.test, filter: { channel: 2 } } })).result;
  expect(rc10rBenchLine([channelOnly], sheet(song))).toBeNull();
});

it("a newer matching test of the same setup supersedes an outdated one, and the checklist line goes by the matching test (spec 222)", async () => {
  const changed = song.map((m) => (m.atSec === 6.5 ? { ...m, atSec: 7 } : m));
  const old = (await file({}, ["pass", "pass", "pass"])).result;
  const retest = (await file({
    recordedAt: "2026-12-17T09:00:00.000Z",
    events: [
      { atSec: 0.5, bytes: [0xb1, 80, 127], result: "pass", detail: null },
      { atSec: 2.5, bytes: [0xb1, 82, 127], result: "pass", detail: null },
      { atSec: 7, bytes: [0xb1, 83, 127], result: "pass", detail: null },
    ],
  })).result;
  expect(supersedingResult(old, [old, retest], sheet(changed))).toBe(retest);
  expect(supersedingResult(retest, [old, retest], sheet(changed))).toBeNull();
  // A test over another transport, or an older one, supersedes nothing.
  const trs = { ...retest, transport: "TRS MIDI" } as BenchResult;
  expect(supersedingResult(old, [old, trs], sheet(changed))).toBeNull();
  expect(supersedingResult(retest, [retest, old], sheet(song))).toBeNull();
  // A newer import of an outdated file does not hide the test that matches.
  const lateStale = { ...old, recordedAt: "2026-12-18T09:00:00.000Z" } as BenchResult;
  expect(rc10rBenchLine([retest, lateStale], sheet(changed))).toEqual({ ok: true, text: "Bench test on 17 Dec 2026, USB MIDI: all 3 cues passed" });
});
