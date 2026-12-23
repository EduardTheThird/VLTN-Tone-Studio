import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { planJoins, type JoinSide } from "@/song/performance/join-preview";
import { resetStageActivity, setStageBusy } from "@/state/stage-activity";
import { JoinPreviews } from "./JoinPreviews";

const listen = vi.hoisted(() => vi.fn());
vi.mock("@/song/performance/join-listen", () => ({ listenToJoin: listen }));

const side = (entry: number, title: string, extra: Partial<JoinSide> = {}): JoinSide => ({
  entry,
  title,
  bpm: 120,
  beatsPerBar: 4,
  countInBars: 0,
  seconds: 180,
  endBehaviour: "next",
  waitsForPlay: false,
  rhythmCues: false,
  savedRhythm: false,
  preparation: null,
  drums: null,
  clock: false,
  opening: [],
  closing: [],
  ...extra,
});
const joins = planJoins(
  [
    side(1, "Insomnia", { closing: [{ channel: 1, program: 4 }] }),
    side(2, "Silence", { preparation: { groups: 1, waitMs: 1000 }, opening: [{ channel: 1, program: 9 }] }),
    side(3, "Outro", { endBehaviour: "loop" }),
    side(4, "Encore"),
  ],
  { crossfade: 0, armed: true },
);
const ids = ["a", "b", "c", "d"];
const titles = ["Insomnia", "Silence", "Outro", "Encore"];

afterEach(() => {
  cleanup();
  listen.mockReset();
  resetStageActivity();
});

it("shows each join with why it stops, its steps, its owners and its warnings", () => {
  render(<JoinPreviews joins={joins} ids={ids} titles={titles} />);
  const first = screen.getByRole("listitem", { name: "Join from entry 1 to entry 2" });
  expect(within(first).getByText("Stops between songs")).toBeTruthy();
  expect(within(first).getByText("Insomnia plays to its end, then Silence starts after 1 s of pedal setup.")).toBeTruthy();
  expect(within(first).getByText("Silence sends 1 Before song command before it starts.")).toBeTruthy();
  const steps = within(first).getByRole("list", { name: "Steps of the join from entry 1 to entry 2" });
  expect(steps.textContent).toContain("Pedal setup for Silence: 0 s to 1 s");
  expect(within(first).getByText("Channel 1 preset")).toBeTruthy();
  expect(within(first).getByText(/is cut when the preset changes/)).toBeTruthy();
  // A looping song's join only happens on a skip, so there is nothing to listen to
  const loop = screen.getByRole("listitem", { name: "Join from entry 3 to entry 4" });
  expect(within(loop).queryByRole("button", { name: "Listen" })).toBeNull();
});

it("listens to a join without MIDI and stops it", async () => {
  const stop = vi.fn();
  let end: () => void = () => {};
  listen.mockResolvedValue({ stop, ended: new Promise<void>((resolve) => (end = resolve)) });
  render(<JoinPreviews joins={joins} ids={ids} titles={titles} />);
  const second = screen.getByRole("listitem", { name: "Join from entry 2 to entry 3" });
  await act(async () => fireEvent.click(within(second).getByRole("button", { name: "Listen" })));
  expect(listen.mock.calls[0].slice(0, 3)).toEqual([joins[1], "b", "c"]);
  expect(within(second).getByRole("status").textContent).toBe("Playing the join on Main. Nothing is sent to MIDI.");
  await act(async () => fireEvent.click(within(second).getByRole("button", { name: "Stop listening" })));
  expect(stop).toHaveBeenCalled();
  expect(within(second).getByRole("button", { name: "Listen" })).toBeTruthy();
  await act(async () => end());
});

it("stops when a song starts, and can't start while one plays, since both use Main", async () => {
  const stop = vi.fn();
  listen.mockResolvedValue({ stop, ended: new Promise<void>(() => {}) });
  render(<JoinPreviews joins={joins} ids={ids} titles={titles} />);
  await act(async () => fireEvent.click(screen.getAllByRole("button", { name: "Listen" })[0]));
  expect(screen.getByRole("button", { name: "Stop listening" })).toBeTruthy();
  act(() => setStageBusy(true));
  expect(stop).toHaveBeenCalled();
  for (const button of screen.getAllByRole<HTMLButtonElement>("button", { name: "Listen" })) expect(button.disabled).toBe(true);
  expect(screen.getByText("Listen waits until the song or set stops, so it never plays over it.")).toBeTruthy();
  act(() => resetStageActivity());
  expect(screen.getAllByRole<HTMLButtonElement>("button", { name: "Listen" })[0].disabled).toBe(false);
});

it("says why a listen could not start", async () => {
  listen.mockRejectedValue(new Error("Missing or damaged audio: Bass."));
  render(<JoinPreviews joins={joins} ids={ids} titles={titles} />);
  await act(async () => fireEvent.click(screen.getAllByRole("button", { name: "Listen" })[0]));
  expect(screen.getByRole("alert").textContent).toBe("Missing or damaged audio: Bass.");
});
