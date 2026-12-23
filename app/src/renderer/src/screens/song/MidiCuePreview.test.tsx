import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { createStore } from "zustand/vanilla";
import type { Cue } from "@/song/performance/chart";
import type { PerformanceSession } from "@/song/performance/session";
import { MidiCuePreview } from "./MidiCuePreview";

const download = vi.hoisted(() => vi.fn());
vi.mock("@/lib/download-text", async (original) => ({ ...(await original<object>()), downloadText: download }));

const cue = (time: number, messages: number[][], extra: Partial<Cue> = {}) => ({ time, messages, text: "cue", ...extra }) as Cue;
const start = cue(0, [[0xb1, 80, 127]], { managed: "rhythm", label: "RC-10R: Start" });
const patch = cue(4, [[0xc0, 5]], { label: "Verse patch" });

function show(sent: Cue[], all: Cue[], routed: Cue[] = []) {
  const store = createStore(() => ({ cues: sent, routedCues: routed, sections: [], bpm: 120, clock: false, clockGrid: null, parseError: "" }));
  render(<MidiCuePreview session={{ store } as unknown as PerformanceSession} song={{ title: "Opening", beatsPerBar: 4, firstBeatSec: 0, pedals: [], cues: all }} />);
  const details = screen.getByText("Preview MIDI cues").closest("details")!;
  details.open = true;
  fireEvent(details, new Event("toggle"));
}
const exported = () => {
  fireEvent.click(screen.getByRole("button", { name: "Download cue sheet for the bench (JSON)" }));
  return (JSON.parse(download.mock.calls.at(-1)![2]) as { messages: { bytes: number[] }[] }).messages.map((message) => message.bytes);
};

afterEach(() => {
  cleanup();
  download.mockReset();
});

it("exports the RC-10R cues for the bench while the fallback drums play, and says the list leaves them out", () => {
  show([patch], [start, patch]);
  expect(screen.queryByText("RC-10R: Start")).toBeNull();
  expect(screen.getByText(/its RC-10R cues are not sent and this list leaves them out/)).toBeTruthy();
  expect(exported()).toEqual([[0xb1, 80, 127], [0xc0, 5]]);
});

it("still offers the bench sheet when the song's only cues are the RC-10R's", () => {
  show([], [start]);
  expect(screen.getByText("No cues to send.")).toBeTruthy();
  expect(exported()).toEqual([[0xb1, 80, 127]]);
});

it("adds no note when the pedal plays", () => {
  show([start, patch], [start, patch]);
  expect(screen.getByText("RC-10R: Start")).toBeTruthy();
  expect(screen.queryByText(/this list leaves them out/)).toBeNull();
});

it("lists cues for a named output with where they go, and leaves them out of the bench sheet", () => {
  show([patch], [patch], [cue(2, [[0xc0, 7]], { label: "Blue wash", role: "lights" })]);
  expect(screen.getByText("Blue wash").closest("tr")!.textContent).toContain("Chart, to >lights");
  expect(exported()).toEqual([[0xc0, 5]]);
});
