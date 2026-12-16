import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { createStore } from "zustand/vanilla";
import type { PerformanceSession } from "@/song/performance/session";
import { MidiDeviceCheck } from "./MidiDeviceCheck";

const device = vi.hoisted(() => ({ device: "gp180", firmware: "1.2.0" as string | null }));
vi.mock("@/state/device", () => ({ useDevice: (select: (s: unknown) => unknown) => select(device) }));

afterEach(cleanup);

function session(name: string) {
  const port = { id: "p1", name, state: "connected" };
  const store = createStore(() => ({
    access: { outputs: new Map([["p1", port]]), inputs: new Map() },
    bluetooth: null,
    portId: "p1",
    armedOutput: null,
    rehearsal: false,
    playing: false,
    starting: false,
    playlistPlaying: false,
    inputId: null,
    portsVersion: 0,
  }));
  return { store, sendPerformance: vi.fn() } as unknown as PerformanceSession;
}

it("shows the cue checks for the selected output's pedal, against the firmware the editor read", () => {
  render(<MidiDeviceCheck session={session("GP-180")} />);
  const card = screen.getByLabelText("Cue checks on a real pedal");
  expect(card.textContent).toContain("GP-180 · firmware 1.2.0 · USB");
  expect(screen.getByText("One-time tempo").closest("li")?.textContent).toContain("Checked only on firmware 1.1.1, and this pedal reports 1.2.0.");
  expect(screen.queryByText("Editor writes")).toBeNull();
});

it("says no result applies to an output it cannot identify", () => {
  render(<MidiDeviceCheck session={session("IAC Driver Bus 1")} />);
  expect(screen.getByLabelText("Cue checks on a real pedal").textContent).toContain("Pedal not identified");
});
