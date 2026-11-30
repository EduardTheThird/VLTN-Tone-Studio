import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { PerformanceSession } from "@/song/performance/session";
import type { RigCard } from "@/song/performance/my-rig";
import { PEDAL_PROFILES } from "@/song/performance/pedal-profiles";
import { LineCheck } from "./LineCheck";

vi.mock("@/song/performance/session", () => ({
  useSession: (session: { state: unknown }, select: (state: unknown) => unknown) => select(session.state),
  selectArmed: (state: { armed: boolean }) => state.armed,
  selectOutput: (state: { output: unknown }) => state.output,
}));
vi.mock("@/song/performance/pedal-library", () => ({ usePedalLibrary: () => ({ channels: { "boss-rc10r": 2 }, assignments: {} }) }));

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  cleanup();
});

const card = (id: string, channel: number) => ({ profile: PEDAL_PROFILES.find((p) => p.id === id)!, channel, lines: [], recall: [] }) as RigCard;

function fixture() {
  const identify = vi.fn();
  const sendPerformance = vi.fn();
  const state = { armed: true, output: { state: "connected" }, playing: false, starting: false, player: { identify } };
  const session = { state, sendPerformance } as unknown as PerformanceSession;
  render(<LineCheck session={session} cards={[card("boss-rc10r", 2)]} />);
  return { identify, sendPerformance };
}

it("plays numbered beeps per output, starts and stops the RC-10R, and keeps what was heard", () => {
  const { identify, sendPerformance } = fixture();
  expect(screen.getByText(/No line check yet/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Start line check" }));
  fireEvent.click(screen.getAllByRole("button", { name: "Play" })[1]);
  expect(identify).toHaveBeenCalledWith("main", "right", 2);
  fireEvent.click(screen.getByRole("button", { name: "Send" }));
  expect(sendPerformance.mock.calls.map(([bytes]) => bytes)).toEqual([
    [0xb1, 80, 127],
    [0xb1, 80, 0],
  ]);
  act(() => vi.advanceTimersByTime(2000));
  expect(sendPerformance.mock.calls.slice(2).map(([bytes]) => bytes)).toEqual([
    [0xb1, 83, 127],
    [0xb1, 83, 0],
  ]);
  fireEvent.click(screen.getByRole("button", { name: "Missing Main right" }));
  expect(screen.getByText(/not heard: Main right/)).toBeTruthy();
  expect(localStorage.getItem("vltn.performance.line-check.v1")).toContain("missing");
});
