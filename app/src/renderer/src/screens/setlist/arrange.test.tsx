// Arranging a preset setlist on the simulated pedal: the presets are copied into consecutive slots in setlist order, each slot is
// read back, and the setlist then points at the new slots.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { arrangeSteps } from "@/screens/library/plans";
import { isEmptyName } from "@/screens/library/store";
import { useDevice } from "@/state/device";
import { arrangeBlock, ArrangeDialog, suggestTarget } from "./ArrangeDialog";
import type { Setlist } from "./setlist";
import { useSetlists } from "./store";

// Radix Select scrolls the chosen option into view, which jsdom lacks.
Element.prototype.scrollIntoView ??= () => {};
vi.stubGlobal("fetch", async (url: string) => new Response(readFileSync(resolve(`.${decodeURIComponent(url)}`))));

describe("arrangeSteps", () => {
  it("copies in the given order, repeats a slot, skips a slot already in place and refuses to run past the end", () => {
    expect(arrangeSteps([9, 2, 9], 2, 100)).toEqual([
      { slot: 3, from: 2 },
      { slot: 4, from: 9 },
      { slot: 2, from: 9 },
    ].sort((a, b) => a.slot - b.slot));
    expect(arrangeSteps([1, 2], 99, 100)).toBeNull();
    expect(arrangeSteps([], 0, 100)).toBeNull();
  });
});

describe("suggestTarget", () => {
  it("starts at the first run of empty slots long enough, else at the first slot", () => {
    const names = ["A", "", "B", "", ""].map((name, slot) => ({ slot, name }));
    expect(suggestTarget(names, 2, 5)).toBe(3);
    expect(suggestTarget(names, 3, 5)).toBe(0);
  });

  it("reads the GP-180's blank patch as an empty slot", () => {
    const device = useDevice.getState().device;
    useDevice.setState({ device: "gp180" });
    try {
      const names = ["Insomnia", "Silence", "It's GP-180", "It's GP-180", "It's GP-180"].map((name, slot) => ({ slot, name }));
      expect(suggestTarget(names, 3, 5)).toBe(2);
      expect(isEmptyName("It's GP-180")).toBe(true);
      expect(isEmptyName("Insomnia")).toBe(false);
    } finally {
      useDevice.setState({ device });
    }
  });
});

describe("arrangeBlock", () => {
  const list: Setlist = { id: "l", name: "Friday", device: "gp5", items: [{ id: "a", slot: 1, name: "A", note: "" }] };
  const pedal = { status: "connected", device: "gp5", mode: "webmidi", gp50Extras: false, names: [{ slot: 1, name: "A" }] };
  it("keeps a real pedal out until Experimental pedal commands is on, and lets the simulator in", () => {
    expect(arrangeBlock(list, pedal)).toMatch(/experimental/);
    expect(arrangeBlock(list, { ...pedal, gp50Extras: true })).toBeNull();
    expect(arrangeBlock(list, { ...pedal, mode: "mock" })).toBeNull();
  });
  it("waits for the right pedal and for presets that still match", () => {
    expect(arrangeBlock(list, { ...pedal, mode: "mock", device: "gp200" })).toBe("Connect the GP-5 to arrange this setlist.");
    expect(arrangeBlock(list, { ...pedal, mode: "mock", names: [{ slot: 1, name: "B" }] })).toMatch(/renamed or moved/);
  });
});

describe("arranging on the simulated pedal", () => {
  beforeAll(async () => {
    await useDevice.getState().connect("mock");
  });
  afterAll(async () => {
    cleanup();
    await useDevice.getState().disconnect();
  });

  it("copies the setlist's presets into consecutive slots and points the setlist at them", async () => {
    const names = useDevice.getState().names;
    const used = names.filter((n) => !isEmptyName(n.name));
    const picks = [used[5], used[1], used[3]];
    const list: Setlist = { id: "gig", name: "Friday", device: "gp5", items: picks.map((n, i) => ({ id: `i${i}`, slot: n.slot, name: n.name.trim(), note: "" })) };
    useSetlists.setState({ setlists: [list], currentId: "gig" });
    const target = 90;
    render(<ArrangeDialog list={list} open onOpenChange={() => {}} />);
    fireEvent.click(screen.getByRole("combobox"));
    fireEvent.click(await screen.findByRole("option", { name: "90" }));
    fireEvent.click(screen.getByRole("button", { name: "Review the writes" }));
    fireEvent.click(await screen.findByRole("button", { name: "Write 3 slots" }));
    await waitFor(() => expect(useSetlists.getState().setlists[0].items.map(({ slot }) => slot)).toEqual([target, target + 1, target + 2]), { timeout: 20000 });
    const after = useDevice.getState().names;
    expect([target, target + 1, target + 2].map((slot) => after.find((n) => n.slot === slot)?.name.trim())).toEqual(picks.map((n) => n.name.trim()));
    // The originals stay where they were.
    expect(picks.map((n) => after.find((m) => m.slot === n.slot)?.name)).toEqual(picks.map((n) => n.name));
  }, 30000);
});
