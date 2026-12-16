/// <reference types="node" />
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useDevice } from "@/state/device";
import { useSongLibrary } from "@/song/library";
import { emptyLibrary, type LibrarySong } from "@shared/song-library";
import { useTones } from "./store";
import { SlotPanel } from "./SlotPanel";

// A preset from the bundled backup that plays SnapTone 51 (see usage.test.ts).
const ALEXI = new Uint8Array(readFileSync(join(__dirname, "../../gp5/fixtures/backup/53-ALEXI-1.prst")));

// The tooltip measures its trigger with ResizeObserver, which jsdom lacks.
class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}

beforeEach(async () => {
  vi.stubGlobal("ResizeObserver", ResizeObserverStub);
  await useDevice.getState().connect("mock", { mockDevice: "gp180" });
  useDevice.setState({ snapTones: [{ slot: 51, name: "Lead cap", kind: "user" }], userIRs: [] });
  useTones.setState({ usage: { source: "the test backup", presets: [{ slot: 53, name: "ALEXI-1", prst: ALEXI }] } as never });
});
afterEach(async () => {
  cleanup();
  useSongLibrary.setState({ index: emptyLibrary() });
  useTones.setState({ usage: null });
  await useDevice.getState().disconnect();
  vi.unstubAllGlobals();
});

const song = (id: string, title: string, chart: string): LibrarySong => ({
  id, title, artist: "", sourceName: "song", duration: 10, audio: [], settings: { "": chart }, updated: "",
});

it("names the saved songs that recall a preset using the slot, and the songs it could not check (spec 243)", async () => {
  useSongLibrary.setState({
    index: {
      ...emptyLibrary(),
      songs: [
        song("a", "Insomnia", "[0:00] {midi:cc 16 0 0} {midi:pc 16 53} {label:GP-180: 054 ALEXI-1}"),
        song("b", "Ghost", "[0:00] {midi:cc 16 0 0} {midi:pc 16 53}"),
        song("c", "Silence", "[0:00] {midi:cc 16 0 0} {midi:pc 16 7} {label:GP-180: 008 Other}"),
      ],
    },
  });
  render(<TooltipProvider delayDuration={0}><SlotPanel onAddNam={() => {}} /></TooltipProvider>);
  fireEvent.focus(screen.getByRole("button", { name: "SnapTone 51, Lead cap" }));
  const tip = (await screen.findAllByText(/Recalled by Insomnia/))[0].textContent ?? "";
  expect(tip).toContain("Used in 054 ALEXI-1. Recalled by Insomnia (054). Not checked: Ghost");
  expect(tip).not.toContain("Silence");
});
