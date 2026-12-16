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

it("asks separately whether a private click reached the PA", async () => {
  const { useOutputSettings } = await import("@/song/audio/output-settings");
  const { DEFAULT_OUTPUTS } = await import("@/song/audio/outputs");
  useOutputSettings.getState().update({ ...DEFAULT_OUTPUTS, buses: { ...DEFAULT_OUTPUTS.buses, click: { channels: [2, 3], gain: 1 } } });
  const { identify } = fixture();
  fireEvent.click(screen.getByRole("button", { name: "Start line check" }));
  expect(screen.getByText("Click on the PA")).toBeTruthy();
  fireEvent.click(screen.getAllByRole("button", { name: "Play" })[3]);
  expect(identify).toHaveBeenLastCalledWith("click", "both", 3);
  fireEvent.click(screen.getByRole("button", { name: "Heard Click" }));
  fireEvent.click(screen.getByRole("button", { name: "Heard Click on the PA" }));
  expect(screen.getByRole("button", { name: "Heard Click on the PA" }).textContent).toBe("PA played it");
  expect(screen.getByText(/the click reached the PA/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Missing Click on the PA" }));
  expect(screen.getByRole("button", { name: "Missing Click on the PA" }).textContent).toBe("PA silent");
  useOutputSettings.getState().update(DEFAULT_OUTPUTS);
});

it("keeps the outputs a check ran on and says when they have changed since (spec 209)", async () => {
  const { useOutputSettings } = await import("@/song/audio/output-settings");
  const { DEFAULT_OUTPUTS } = await import("@/song/audio/outputs");
  const onyx = { ...DEFAULT_OUTPUTS, label: "Onyx8", deviceId: "onyx", buses: { ...DEFAULT_OUTPUTS.buses, click: { channels: [2, 3] as [number, number], gain: 1 } } };
  useOutputSettings.getState().update(onyx);
  fixture();
  fireEvent.click(screen.getByRole("button", { name: "Start line check" }));
  fireEvent.click(screen.getByRole("button", { name: "Missing Click on the PA" }));
  expect(JSON.parse(localStorage.getItem("vltn.performance.line-check.v1")!).route.text).toBe("Main: Onyx8 1/2, click: Onyx8 3/4");
  expect(screen.queryByText(/doesn't cover them/)).toBeNull();
  act(() => useOutputSettings.getState().update({ ...onyx, buses: { ...onyx.buses, click: { channels: [4, 5], gain: 1 } } }));
  expect(screen.getByRole("status").textContent).toBe(
    "That check was for Main: Onyx8 1/2, click: Onyx8 3/4. The outputs are now Main: Onyx8 1/2, click: Onyx8 5/6, so it doesn't cover them. Run it again.",
  );
  useOutputSettings.getState().update(DEFAULT_OUTPUTS);
});
