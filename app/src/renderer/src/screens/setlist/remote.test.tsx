import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import { runAction } from "@/song/performance/actions";
import { useDevice } from "@/state/device";
import { useNav } from "@/state/nav";
import { useMidiConfiguration } from "@/song/performance/midi-configuration";
import type { Binding } from "@/song/performance/bindings";
import { selectPreset, stepPreset, useSetlistRemote } from "./remote";
import { useSetlists } from "./store";
import { resetShowLogForTests, showLogData } from "@/song/performance/show-log-store";

const switched = vi.hoisted(() => [] as number[]);
vi.mock("@/app/preset-switch", () => ({ requestPresetSwitch: async (slot: number) => void switched.push(slot) }));
const toasts = vi.hoisted(() => [] as string[]);
vi.mock("@/app/notify", () => ({ showToast: ({ title }: { title: string }) => void toasts.push(title) }));

const gig = {
  id: "gig",
  name: "Friday",
  device: "gp5" as const,
  items: [
    { id: "a", slot: 4, name: "Clean", note: "" },
    { id: "b", slot: 9, name: "Crunch", note: "" },
    { id: "c", slot: 2, name: "Lead", note: "" },
  ],
};

const pedal = (patch: Partial<ReturnType<typeof useDevice.getState>>) => useDevice.setState({ status: "connected", device: "gp5", busy: null, slot: null, ...patch });

beforeEach(() => {
  switched.length = 0;
  toasts.length = 0;
  useSetlists.setState({ setlists: [gig], currentId: "gig" });
  pedal({});
});
afterEach(cleanup);

it("steps through the open setlist from the pedal's current preset, wrapping at the ends", () => {
  expect(stepPreset(1)).toBeUndefined();
  pedal({ slot: 9 });
  stepPreset(1);
  stepPreset(-1);
  pedal({ slot: 2 });
  stepPreset(1);
  expect(switched).toEqual([4, 2, 4, 4]);
});

it("goes to an item by its number, and says how many there are when it is past the end", () => {
  expect(selectPreset(2)).toBeUndefined();
  expect(switched).toEqual([9]);
  expect(selectPreset(4)).toBe("Friday has 3 presets.");
});

it("explains why it can't switch instead of switching", () => {
  pedal({ device: "gp200" });
  expect(stepPreset(1)).toMatch(/Friday is for the .*, and the .* is connected\./);
  pedal({ busy: "reading" as never });
  expect(stepPreset(1)).toMatch(/busy/);
  pedal({ status: "disconnected" as never });
  expect(selectPreset(1)).toMatch(/isn't connected/);
  useSetlists.setState({ currentId: null });
  expect(stepPreset(1)).toBe("Open a preset setlist first.");
  expect(switched).toEqual([]);
});

it("is reachable as remote control actions", () => {
  const host = { setlistStep: stepPreset, setlistSelect: selectPreset } as never;
  runAction({ action: "setlist.next" }, host);
  runAction({ action: "setlist.select", index: 3 }, host);
  expect(switched).toEqual([4, 2]);
  expect(runAction({ action: "setlist.select", index: 0 }, host)).toBe("Setlist preset must be between 1 and 99.");
});

const keys: Binding[] = [
  { action: "setlist.next", source: "key", match: { key: "n" } },
  { action: "transport.play", source: "key", match: { key: "p" } },
];

it("runs preset setlist keys on other screens and leaves Songs & sets to its own session", () => {
  useMidiConfiguration.setState({ bindings: keys, input: null });
  useNav.setState({ screen: "setlist" });
  renderHook(() => useSetlistRemote());
  const n = new KeyboardEvent("keydown", { key: "n", cancelable: true });
  window.dispatchEvent(n);
  expect(n.defaultPrevented).toBe(true);
  // Only preset setlist actions run away from Songs & sets.
  const p = new KeyboardEvent("keydown", { key: "p", cancelable: true });
  window.dispatchEvent(p);
  expect(p.defaultPrevented).toBe(false);
  expect(switched).toEqual([4]);

  act(() => useNav.setState({ screen: "song" }));
  window.dispatchEvent(new KeyboardEvent("keydown", { key: "n", cancelable: true }));
  expect(switched).toEqual([4]);
});

it("shows the hint when a setlist key can't switch", () => {
  useMidiConfiguration.setState({ bindings: keys, input: null });
  useNav.setState({ screen: "rig" });
  useSetlists.setState({ currentId: null });
  renderHook(() => useSetlistRemote());
  window.dispatchEvent(new KeyboardEvent("keydown", { key: "n", cancelable: true }));
  expect(toasts).toEqual(["Open a preset setlist first."]);
});

it("marks a moment for the show report from any screen, and notes the setlist action it ran", () => {
  resetShowLogForTests();
  useMidiConfiguration.setState({ bindings: [...keys, { action: "show.mark", source: "key", match: { key: "m" } }], input: null });
  useNav.setState({ screen: "rig" });
  renderHook(() => useSetlistRemote());
  const m = new KeyboardEvent("keydown", { key: "m", cancelable: true });
  window.dispatchEvent(m);
  window.dispatchEvent(new KeyboardEvent("keydown", { key: "n", cancelable: true }));
  expect(m.defaultPrevented).toBe(true);
  expect(toasts).toEqual(["Moment marked"]);
  expect(showLogData().events.map(({ kind, action }) => (action ? `${kind} ${action}` : kind))).toEqual(["mark", "action setlist.next"]);
  resetShowLogForTests();
});
