import { afterEach, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { BENCH_RESULT_FORMAT, cueDigestOf, resetBenchResultsForTests, settingsDigestOf, useBenchResults, type BenchResult } from "@/song/performance/bench-result";
import type { CueSheet } from "@/song/performance/cue-sheet";
import { BenchResults } from "./BenchResults";

afterEach(() => {
  cleanup();
  resetBenchResultsForTests();
});

const sheet: CueSheet = {
  format: "cue-sheet-v1", song: "Insomnia", bpm: 120, beatsPerBar: 4, firstBeatSec: 0.5, clock: { on: true, follows: "tempo" },
  messages: [
    { atSec: 0.5, bytes: [0xb1, 80, 127], label: "RHY START", device: "RC-10R" },
    { atSec: 2.5, bytes: [0xb1, 82, 127], label: "Fill", device: "RC-10R" },
  ],
  coverage: { timed: 2, lifecycle: {}, unplaced: 0, malformed: 0, capped: 0, ambiguous: 0, tempo: "steady" },
};

async function resultText(fill = 82, mark: "pass" | "fail" = "fail", recordedAt = "2026-12-16T10:00:00.000Z") {
  const base = {
    song: "Insomnia", name: "Replay", recordedAt, transport: "USB MIDI" as const, sync: "USB", firmware: "1.02",
    output: "RC-10R", controlChannel: 2,
    test: { filter: { device: "RC-10R" }, offsetBars: 0, speed: 1, clock: true, sendStart: false, allowPhraseRecall: false },
    tempo: { bpm: 120, beatsPerBar: 4, firstBeatSec: 0.5 }, covered: { fromSec: 0, toSec: 2.5 },
    events: [
      { atSec: 0.5, bytes: [0xb1, 80, 127], result: "pass" as const, detail: null },
      { atSec: 2.5, bytes: [0xb1, fill, 127], result: mark, detail: mark === "fail" ? ("missed" as const) : null },
    ],
  };
  const full: BenchResult = { ...base, cueDigest: await cueDigestOf(base), settingsDigest: await settingsDigestOf(base.test) };
  return JSON.stringify({ format: BENCH_RESULT_FORMAT, ...full });
}

const upload = (text: string) =>
  fireEvent.change(screen.getByLabelText("Bench result file"), { target: { files: [new File([text], "result.json", { type: "application/json" })] } });

it("imports a Workbench result, shows its counts and failed cues, and can forget it (spec 222)", async () => {
  render(<BenchResults songKey="song-a" sheet={sheet} />);
  upload(await resultText());
  await waitFor(() => expect(screen.getByRole("status").textContent).toBe("Saved the 16 Dec 2026 USB MIDI test of RC-10R cues: 1 of 2 cues passed, 1 failed."));
  const item = within(screen.getByRole("list", { name: "Saved bench results" })).getAllByRole("listitem")[0];
  expect(item.dataset.matches).toBe("true");
  expect(item.textContent).toContain("USB MIDI, firmware 1.02 · RC-10R cues, clock on");
  expect(within(item).getByRole("list", { name: "Failed cues" }).textContent).toBe("0:02.5 B1 52 7F: missed");
  fireEvent.click(screen.getByRole("button", { name: "Forget the 16 Dec 2026 USB MIDI bench result" }));
  expect(screen.queryByRole("list", { name: "Saved bench results" })).toBeNull();
  expect(useBenchResults.getState().bySong["song-a"]).toBeUndefined();
});

it("says Test no longer matches for a result of other cues, and a bad file leaves the saved results as they were", async () => {
  render(<BenchResults songKey="song-a" sheet={sheet} />);
  upload(await resultText(84, "pass"));
  await waitFor(() => expect(screen.getByRole("status").textContent).toMatch(/no longer matches this song: 1 tested cue is no longer in the song/));
  expect(screen.getByText(/Test no longer matches: .*Replay the song on the bench again\./)).toBeTruthy();
  upload("{ nope");
  await waitFor(() => expect(screen.getByRole("status").textContent).toBe(`Choose a ${BENCH_RESULT_FORMAT} JSON file.`));
  expect(useBenchResults.getState().bySong["song-a"]).toHaveLength(1);
});

it("shows an outdated test as superseded once a newer test of the same setup matches the song (spec 222)", async () => {
  render(<BenchResults songKey="song-a" sheet={sheet} />);
  upload(await resultText(84, "pass"));
  await waitFor(() => expect(screen.getByText(/Test no longer matches/)).toBeTruthy());
  upload(await resultText(82, "pass", "2026-12-17T10:00:00.000Z"));
  await waitFor(() => expect(screen.getAllByRole("listitem")).toHaveLength(2));
  const [newest, older] = within(screen.getByRole("list", { name: "Saved bench results" })).getAllByRole("listitem");
  expect(newest.textContent).toContain("all 2 cues passed");
  expect(older.dataset.superseded).toBe("true");
  expect(older.textContent).toContain("Superseded by the 17 Dec 2026 test, which matches the song's cues as they are now.");
  expect(screen.queryByText(/Test no longer matches/)).toBeNull();
});
