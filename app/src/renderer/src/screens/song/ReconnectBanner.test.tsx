import { afterEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createStore } from "zustand/vanilla";
import type { ReconnectNotice } from "@/song/performance/session-core";
import type { PerformanceSession } from "@/song/performance/session";
import { ReconnectBanner } from "./ReconnectBanner";

function fakeSession(reconnected: ReconnectNotice | null) {
  const store = createStore(() => ({ reconnected }));
  const actions = { sendCuesAfterReconnect: vi.fn(), keepCuesOffAfterReconnect: vi.fn() };
  return { session: { store, ...actions } as unknown as PerformanceSession, store, ...actions };
}

afterEach(cleanup);

it("shows nothing until an output came back mid-song", () => {
  render(<ReconnectBanner session={fakeSession(null).session} />);
  expect(screen.queryByRole("alert")).toBeNull();
});

it("names the device, says nothing was sent and sends again only when tapped", () => {
  const { session, store, sendCuesAfterReconnect } = fakeSession({ device: "GP-180", pedalDrums: false });
  render(<ReconnectBanner session={session} />);
  const text = screen.getByRole("alert").textContent ?? "";
  expect(text).toContain("GP-180 connected. Check pedal before sending.");
  expect(text).toContain("no patch or trigger was sent");
  expect(text).not.toContain("RC-10R");
  expect(sendCuesAfterReconnect).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Send from the next cue" }));
  expect(sendCuesAfterReconnect).toHaveBeenCalledTimes(1);
  act(() => store.setState({ reconnected: null }));
  expect(screen.queryByRole("alert")).toBeNull();
});

it("says the song pauses for the RC-10R drums, and keeps cues off on request", () => {
  const { session, keepCuesOffAfterReconnect } = fakeSession({ device: "RC-10R", pedalDrums: true });
  render(<ReconnectBanner session={session} large />);
  expect(screen.getByRole("alert").textContent).toContain("so the RC-10R drums can start in time");
  fireEvent.click(screen.getByRole("button", { name: "Keep cues off" }));
  expect(keepCuesOffAfterReconnect).toHaveBeenCalledTimes(1);
});
