import { afterEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createStore } from "zustand/vanilla";
import { useOutputSettings } from "@/song/audio/output-settings";
import type { PerformanceSession } from "@/song/performance/session";
import { MainLostBanner } from "./MainLostBanner";

function fakeSession(mainLost: string | null) {
  const store = createStore(() => ({ mainLost }));
  const continueOnFallback = vi.fn();
  return { session: { store, continueOnFallback } as unknown as PerformanceSession, store, continueOnFallback };
}

afterEach(() => {
  cleanup();
  useOutputSettings.setState({ activeRoute: null });
});

it("shows nothing until the Main output is lost", () => {
  render(<MainLostBanner session={fakeSession(null).session} />);
  expect(screen.queryByRole("alert")).toBeNull();
});

it("names the lost device and the output that stands in for it, and carries on only when tapped", () => {
  useOutputSettings.setState({ activeRoute: { main: "MacBook Pro Speakers · 1/2", mainFallback: true, mainLost: "Onyx8", click: "Main · 1/2", clickMuted: false, warnings: [] } });
  const { session, store, continueOnFallback } = fakeSession("Onyx8");
  render(<MainLostBanner session={session} />);
  expect(screen.getByRole("alert").textContent).toContain("“Onyx8” disconnected. Playback paused.");
  fireEvent.click(screen.getByRole("button", { name: "Continue on MacBook Pro Speakers" }));
  expect(continueOnFallback).toHaveBeenCalledTimes(1);
  act(() => store.setState({ mainLost: null }));
  expect(screen.queryByRole("alert")).toBeNull();
});

it("says this computer when the fallback is the unnamed system default", () => {
  useOutputSettings.setState({ activeRoute: { main: "System default · 1/2", mainFallback: true, click: "Main · 1/2", clickMuted: false, warnings: [] } });
  render(<MainLostBanner session={fakeSession("Onyx8").session} />);
  expect(screen.getByRole("button").textContent).toBe("Continue on this computer's output");
});
