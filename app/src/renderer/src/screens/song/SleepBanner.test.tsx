import { afterEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createStore } from "zustand/vanilla";
import type { SleepRecovery } from "@/song/performance/session-core";
import type { PerformanceSession } from "@/song/performance/session";
import { SleepBanner } from "./SleepBanner";

function fakeSession(slept: SleepRecovery | null) {
  const store = createStore(() => ({ slept }));
  const actions = { continueAfterSleep: vi.fn(), restartAfterSleep: vi.fn(async () => {}), dismissSleep: vi.fn() };
  return { session: { store, ...actions } as unknown as PerformanceSession, store, ...actions };
}

afterEach(cleanup);

it("shows nothing until a sleep paused the song", () => {
  render(<SleepBanner session={fakeSession(null).session} />);
  expect(screen.queryByRole("alert")).toBeNull();
});

it("names where the song paused and continues only when tapped", () => {
  const { session, store, continueAfterSleep } = fakeSession({ position: 134, cuesWereOn: true, pedalDrums: false });
  render(<SleepBanner session={session} />);
  const text = screen.getByRole("alert").textContent ?? "";
  expect(text).toContain("The computer slept, so playback paused at 2:14.");
  expect(text).toContain("Send cues is off");
  expect(continueAfterSleep).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Continue from 2:14" }));
  expect(continueAfterSleep).toHaveBeenCalledTimes(1);
  act(() => store.setState({ slept: null }));
  expect(screen.queryByRole("alert")).toBeNull();
});

it("offers only the top when the RC-10R plays the drums", () => {
  const { session, restartAfterSleep } = fakeSession({ position: 60, cuesWereOn: false, pedalDrums: true });
  render(<SleepBanner session={session} />);
  expect(screen.queryByRole("button", { name: /Continue from/ })).toBeNull();
  expect(screen.getByRole("alert").textContent).not.toContain("Send cues is off");
  fireEvent.click(screen.getByRole("button", { name: "Back to the top" }));
  expect(restartAfterSleep).toHaveBeenCalledTimes(1);
});

it("can stay paused", () => {
  const { session, dismissSleep } = fakeSession({ position: 5, cuesWereOn: false, pedalDrums: false });
  render(<SleepBanner session={session} />);
  fireEvent.click(screen.getByRole("button", { name: "Stay paused" }));
  expect(dismissSleep).toHaveBeenCalledTimes(1);
});

it("says the audio stopped, and what to check, when the computer stayed awake (spec 213)", () => {
  const { session } = fakeSession({ position: 37, cuesWereOn: false, pedalDrums: false, cause: "audio" });
  render(<SleepBanner session={session} />);
  const alert = screen.getByRole("alert", { name: "Audio stopped" });
  expect(alert.textContent).toContain("The audio output stopped, so playback paused at 0:37.");
  expect(alert.textContent).toContain("Check the audio interface and its cable");
  expect(alert.textContent).not.toContain("slept");
  expect(screen.getByRole("button", { name: "Continue from 0:37" })).toBeTruthy();
});
