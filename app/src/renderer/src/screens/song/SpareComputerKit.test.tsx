import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createStore } from "zustand/vanilla";
import { BUS_NAMES, type OutputConfig } from "@/song/audio/outputs";
import { readLayouts } from "@/song/audio/output-layouts";
import { readControlSetups } from "@/song/performance/control-setups";
import { readMidiConfiguration } from "@/song/performance/midi-configuration";
import type { PerformanceSession } from "@/song/performance/session";
import { SAVED_SETUPS_EVENT, buildSpareKit, spareKitFile } from "@/song/performance/spare-kit";
import { SpareComputerKit } from "./SpareComputerKit";

const buses = Object.fromEntries(BUS_NAMES.map((name, i) => [name, { channels: [i * 2, i * 2 + 1], gain: 1 }])) as OutputConfig["buses"];
const outputs: OutputConfig = { deviceId: "show-id", label: "Onyx8", clickDevice: null, buses };
const kit = buildSpareKit("Friday", outputs, { ...readMidiConfiguration(), output: { id: "p", name: "GP-180", transport: "system" } });

function session() {
  const store = createStore(() => ({ access: { outputs: new Map([["p1", { id: "p1", name: "Other port", state: "connected" }]]), inputs: new Map() }, portsVersion: 0 }));
  return { store } as unknown as PerformanceSession;
}

beforeEach(() => {
  localStorage.clear();
  Object.defineProperty(globalThis.navigator, "mediaDevices", {
    configurable: true,
    value: { enumerateDevices: async () => [{ kind: "audiooutput", deviceId: "here-id", label: "Onyx8" }] },
  });
});
afterEach(cleanup);

it("checks a kit against this computer and adds its layout and controls only when asked", async () => {
  const changed = vi.fn();
  window.addEventListener(SAVED_SETUPS_EVENT, changed);
  render(<SpareComputerKit session={session()} />);
  fireEvent.change(screen.getByLabelText("Spare computer kit file"), { target: { files: [new File([spareKitFile(kit)], "kit.json")] } });
  expect(await screen.findByText("Found: Onyx8")).toBeTruthy();
  expect(screen.getByText(/Not connected here/)).toBeTruthy();
  expect(readLayouts()).toEqual([]);
  fireEvent.click(screen.getByText("Add layout and controls to this computer"));
  expect(readLayouts().map(({ name }) => name)).toEqual(["Friday (show computer)"]);
  expect(readControlSetups().map(({ name }) => name)).toEqual(["Friday"]);
  expect(changed).toHaveBeenCalledTimes(1);
  expect(screen.getByRole("status").textContent).toMatch(/Stop the show computer sending before you turn on Send cues here\./);
  window.removeEventListener(SAVED_SETUPS_EVENT, changed);
});

it("says why a file cannot be read", async () => {
  render(<SpareComputerKit session={session()} />);
  fireEvent.change(screen.getByLabelText("Spare computer kit file"), { target: { files: [new File(["{"], "kit.json")] } });
  expect(await screen.findByText("Choose a spare computer kit saved from Tone Studio.")).toBeTruthy();
});
