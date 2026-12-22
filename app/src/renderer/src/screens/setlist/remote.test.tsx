import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import { runAction } from "@/song/performance/actions";
import { useDevice } from "@/state/device";
import { useNav } from "@/state/nav";
import { useMidiConfiguration } from "@/song/performance/midi-configuration";
import type { Binding } from "@/song/performance/bindings";
import { selectPreset, stepPreset, useSetlistRemote } from "./remote";
import { followPedal, usePlace } from "./place";
import { useSetlists } from "./store";
import { resetShowLogForTests, showLogData } from "@/song/performance/show-log-store";

const switched = vi.hoisted(() => [] as number[]);
/** Whether the pedal follows a switch, as a connected one does. */
const pedalFollows = vi.hoisted(() => ({ on: false }));
vi.mock("@/app/preset-switch", () => ({
  requestPresetSwitch: async (slot: number) => {
    switched.push(slot);
    if (pedalFollows.on) (await import("@/state/device")).useDevice.setState({ slot });
  },
}));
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
  pedalFollows.on = false;
  usePlace.setState({ itemId: null });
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

it("steps past a preset the set uses more than once, also twice in a row", async () => {
  const slots = [4, 9, 4, 4, 2];
  useSetlists.setState({ setlists: [{ ...gig, items: slots.map((slot, i) => ({ id: `i${i}`, slot, name: "Preset", note: "" })) }] });
  pedalFollows.on = true;
  const places: (string | null)[] = [];
  for (let press = 0; press < 6; press++) {
    stepPreset(1);
    await vi.waitFor(() => expect(usePlace.getState().itemId).toBe(`i${press % 5}`));
    places.push(usePlace.getState().itemId);
  }
  expect(places).toEqual(["i0", "i1", "i2", "i3", "i4", "i0"]);
  expect(switched).toEqual([4, 9, 4, 4, 2, 4]);
  stepPreset(-1);
  await vi.waitFor(() => expect(usePlace.getState().itemId).toBe("i4"));
});

it("follows the pedal's own footswitch to the next use of a preset", () => {
  useSetlists.setState({ setlists: [{ ...gig, items: [4, 9, 4, 2].map((slot, i) => ({ id: `i${i}`, slot, name: "Preset", note: "" })) }] });
  const stop = followPedal();
  pedal({ slot: 4 });
  pedal({ slot: 9 });
  pedal({ slot: 4 });
  stop();
  expect(usePlace.getState().itemId).toBe("i2");
  stepPreset(1);
  expect(switched).toEqual([2]);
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

it("picks up a footswitch that is plugged in while another screen is open, and lets go of it when it is unplugged", async () => {
  const port = Object.assign(new EventTarget(), { id: "pedal", name: "Footswitch", state: "connected" });
  const inputs = new Map<string, typeof port>();
  const access = Object.assign(new EventTarget(), { inputs });
  vi.stubGlobal("navigator", Object.assign(Object.create(navigator), { requestMIDIAccess: async () => access }));
  useMidiConfiguration.setState({
    bindings: [{ action: "setlist.next", source: "midi", match: { status: 0xb0, data1: 20 } } as Binding],
    input: { id: "pedal", name: "Footswitch", transport: "system" },
  });
  useNav.setState({ screen: "rig" });
  const listening = vi.spyOn(access, "addEventListener");
  const { unmount } = renderHook(() => useSetlistRemote());
  await vi.waitFor(() => expect(listening).toHaveBeenCalledWith("statechange", expect.any(Function)));
  const added = vi.spyOn(port, "addEventListener");
  const removed = vi.spyOn(port, "removeEventListener");
  inputs.set("pedal", port);
  access.dispatchEvent(new Event("statechange"));
  access.dispatchEvent(new Event("statechange"));
  expect(added).toHaveBeenCalledTimes(1);
  port.state = "disconnected";
  access.dispatchEvent(new Event("statechange"));
  expect(removed).toHaveBeenCalledTimes(1);
  port.state = "connected";
  access.dispatchEvent(new Event("statechange"));
  unmount();
  expect(removed).toHaveBeenCalledTimes(2);
  vi.unstubAllGlobals();
});
