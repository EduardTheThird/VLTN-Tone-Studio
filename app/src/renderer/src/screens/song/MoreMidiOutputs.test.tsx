import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createStore } from "zustand/vanilla";
import { useMidiConfiguration } from "@/song/performance/midi-configuration";
import type { PerformanceSession } from "@/song/performance/session";
import type { DestinationView } from "@/song/performance/session-destinations";
import { MoreMidiOutputs } from "./MoreMidiOutputs";

const port = (id: string, name: string) => ({ id, name, state: "connected" });
const setSending = vi.fn();
function show({ destinations = [] as DestinationView[], clock = false, playing = false } = {}) {
  const outputs = new Map([port("p1", "GP-180"), port("p2", "UM-ONE")].map((p) => [p.id, p]));
  const store = createStore(() => ({ destinations, access: { outputs }, portId: "p1", clock, playing, starting: false, portsVersion: 0 }));
  render(<MoreMidiOutputs session={{ store, destinations: { setSending } } as unknown as PerformanceSession} />);
  return store;
}
const saved = () => useMidiConfiguration.getState().destinations;

beforeEach(() => useMidiConfiguration.setState({ destinations: [] }));
afterEach(() => {
  cleanup();
  setSending.mockReset();
  useMidiConfiguration.setState({ destinations: [] });
});

it("adds an output by name with sending off, and gives it a port of its own", () => {
  show();
  fireEvent.change(screen.getByLabelText("New MIDI output name"), { target: { value: "Stage Lights" } });
  fireEvent.click(screen.getByText("Add output"));
  expect(saved()).toEqual([{ role: "stage-lights", label: "Stage Lights", port: null, clock: false, send: false }]);
  expect(screen.getByText(">stage-lights")).toBeTruthy();
  const select = screen.getByLabelText("Port for Stage Lights") as HTMLSelectElement;
  expect([...select.options].map((option) => [option.textContent, option.disabled])).toEqual([
    ["Select port…", false],
    ["GP-180 (main output)", true],
    ["UM-ONE", false],
  ]);
  fireEvent.change(select, { target: { value: "p2" } });
  expect(saved()[0].port).toEqual({ id: "p2", name: "UM-ONE", transport: "system" });
  expect(saved()[0].send).toBe(false);
});

it("refuses a name that is taken, and takes no more than three outputs", () => {
  show();
  const add = (name: string) => {
    fireEvent.change(screen.getByLabelText("New MIDI output name"), { target: { value: name } });
    fireEvent.click(screen.getByText("Add output"));
  };
  add("Lights");
  add("lights");
  expect(screen.getByRole("alert").textContent).toContain("already called lights");
  add("Looper");
  add("Synth");
  expect(saved().length).toBe(3);
  expect(screen.queryByText("Add output")).toBeNull();
});

it("says what each output does now, and sends only when the performer switches it on", () => {
  useMidiConfiguration.setState({ destinations: [{ role: "lights", label: "Lights", port: { id: "p2", name: "UM-ONE", transport: "system" }, clock: true, send: false }] });
  const store = show({ destinations: [{ role: "lights", state: "off", reason: "" }], clock: true });
  expect(screen.getByRole("status").textContent).toBe("Off. Its cues are held. App clock goes to the main output, so it is not sent here.");
  fireEvent.click(screen.getByLabelText("Send to Lights"));
  expect(setSending).toHaveBeenCalledWith("lights", true);
  act(() => store.setState({ destinations: [{ role: "lights", state: "check", reason: "" }] }));
  expect(screen.getByRole("status").textContent).toContain("Check the device, then send to it again.");
  act(() => store.setState({ destinations: [{ role: "lights", state: "gone", reason: "UM-ONE is not connected." }] }));
  expect(screen.getByRole("status").textContent).toContain("UM-ONE is not connected. Its cues are held.");
  expect((screen.getByLabelText("Send to Lights") as HTMLInputElement).disabled).toBe(true);
});

it("keeps ports, clock and removal still while a song plays, but not the switch", () => {
  useMidiConfiguration.setState({ destinations: [{ role: "lights", label: "Lights", port: { id: "p2", name: "UM-ONE", transport: "system" }, clock: false, send: true }] });
  show({ destinations: [{ role: "lights", state: "on", reason: "" }], playing: true });
  expect((screen.getByLabelText("Port for Lights") as HTMLSelectElement).disabled).toBe(true);
  expect((screen.getByLabelText("Remove Lights") as HTMLButtonElement).disabled).toBe(true);
  expect((screen.getByLabelText("Send to Lights") as HTMLInputElement).disabled).toBe(false);
});
