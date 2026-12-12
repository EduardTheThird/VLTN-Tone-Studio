import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { profileFor } from "@shared/devices";
import { useDevice } from "@/state/device";
import { fromTextRows, parseTextImport } from "./setlist";
import { useSetlists } from "./store";
import { TextImportDialog } from "./TextImportDialog";

const names = [
  { slot: 0, name: "Clean " },
  { slot: 1, name: "Crunch" },
  { slot: 7, name: "Lead" },
  { slot: 9, name: "Lead" },
];
const gp5 = profileFor("gp5");

describe("parseTextImport", () => {
  it("matches slots and names, keeps notes, and skips blanks, comments and a header", () => {
    const rows = parseTextImport("﻿Preset,Note\r\n\n# opener\n7\nclean\n\"Crunch\",\"capo 2, drop D\"\nLead\tsolo\nNope\n", gp5, names);
    expect(rows.map(({ line, slot, name, how, note }) => [line, slot, name, how, note])).toEqual([
      [4, 7, "Lead", "slot", ""],
      [5, 0, "Clean", "name", ""],
      [6, 1, "Crunch", "name", "capo 2, drop D"],
      [7, 7, "Lead", "several", "solo"],
      [8, null, "", "none", ""],
    ]);
  });

  it("reads a slot column and a name column, including lines with no slot", () => {
    const csv = "Slot,Preset,Note\n01,Crunch,opener\n,Clean,name only\n07,Clean,\n,Nope,missing\n";
    const rows = parseTextImport(csv, gp5, names);
    expect(rows.map(({ line, slot, name, how, note, listed }) => [line, slot, name, how, note, listed])).toEqual([
      [2, 1, "Crunch", "slot", "opener", undefined],
      [3, 0, "Clean", "name", "name only", undefined],
      [4, 7, "Lead", "differs", "", "Clean"],
      [5, null, "", "none", "missing", undefined],
    ]);
  });

  it("reads the GP-200's bank labels in either case", () => {
    const rows = parseTextImport("12-c\n01-A\n", profileFor("gp200"), []);
    expect(rows.map(({ slot, how }) => [slot, how])).toEqual([
      [46, "slot"],
      [0, "slot"],
    ]);
  });

  it("keeps a first line that names a preset, even when it looks like a header", () => {
    expect(parseTextImport("Song\nClean", gp5, [...names, { slot: 3, name: "Song" }]).map(({ slot }) => slot)).toEqual([3, 0]);
  });

  it("makes a setlist of the matched rows only", () => {
    const list = fromTextRows("  Friday ", "gp5", parseTextImport("Clean\nNope\n07,last", gp5, names));
    expect(list.name).toBe("Friday");
    expect(list.items.map(({ slot, name, note }) => [slot, name, note])).toEqual([
      [0, "Clean", ""],
      [7, "Lead", "last"],
    ]);
  });
});

describe("TextImportDialog", () => {
  beforeEach(() => {
    useSetlists.setState({ setlists: [], currentId: null });
    useDevice.setState({ status: "connected", device: "gp5", names });
  });
  afterEach(cleanup);

  it("previews the matches and creates the setlist from them", () => {
    let closed = false;
    render(<TextImportDialog file={{ title: "Friday gig", text: "Clean\nNope\nLead" }} device="gp5" onClose={() => (closed = true)} />);
    expect(screen.getByText("not found on the pedal; left out")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Create setlist with 2 presets" }));
    const [list] = useSetlists.getState().setlists;
    expect([list.name, list.items.map(({ slot }) => slot), useSetlists.getState().currentId, closed]).toEqual(["Friday gig", [0, 7], list.id, true]);
  });

  it("warns when the list names another preset for a slot", () => {
    render(<TextImportDialog file={{ title: "Friday", text: "07,Clean" }} device="gp5" onClose={() => {}} />);
    expect(screen.getByText("the list names another preset for this slot; the slot is used")).toBeTruthy();
    expect(screen.getByText(/list: Clean/)).toBeTruthy();
  });

  it("waits for the pedal's preset names before matching", () => {
    useDevice.setState({ names: [] });
    render(<TextImportDialog file={{ title: "Friday", text: "Clean" }} device="gp5" onClose={() => {}} />);
    expect(screen.getByText(/Connect the GP-5 and let its preset names load/)).toBeTruthy();
    expect((screen.getByRole("button", { name: "Create setlist with 0 presets" }) as HTMLButtonElement).disabled).toBe(true);
  });
});
