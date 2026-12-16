import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { BUS_NAMES, type OutputConfig } from "@/song/audio/outputs";
import { LAYOUT_FILE_FORMAT, readLayouts } from "@/song/audio/output-layouts";
import { OutputLayouts } from "./OutputLayouts";

const buses = Object.fromEntries(BUS_NAMES.map((name, i) => [name, { channels: [i * 2, i * 2 + 1], gain: 1 }])) as OutputConfig["buses"];
const config: OutputConfig = { deviceId: "dev-1", label: "Interface", clickDevice: null, buses };
const file = (body: unknown) => new File([JSON.stringify(body)], "club.json", { type: "application/json" });

beforeEach(() => localStorage.clear());
afterEach(cleanup);

it("imports a layout file, replacing one with the same name, and applies it on a matching device", async () => {
  const apply = vi.fn();
  render(<OutputLayouts config={config} devices={[{ deviceId: "other-id", label: "Interface" }]} locked={false} apply={apply} />);
  fireEvent.change(screen.getByLabelText("Output layout file"), { target: { files: [file({ format: LAYOUT_FILE_FORMAT, name: "Club", config })] } });
  expect(await screen.findByText("Imported Club. Check the devices, then apply it.")).toBeTruthy();
  fireEvent.change(screen.getByLabelText("Output layout file"), { target: { files: [file({ format: LAYOUT_FILE_FORMAT, name: "club", config })] } });
  expect(await screen.findByText("Replaced club. Check the devices, then apply it.")).toBeTruthy();
  expect(readLayouts().map(({ name }) => name)).toEqual(["club"]);
  fireEvent.click(screen.getByText("Apply output layout"));
  expect(apply).toHaveBeenCalledWith(expect.objectContaining({ deviceId: "other-id", label: "Interface" }));
});

it("says when a file is not a layout", async () => {
  render(<OutputLayouts config={config} devices={[]} locked={false} apply={vi.fn()} />);
  fireEvent.change(screen.getByLabelText("Output layout file"), { target: { files: [new File(["{"], "x.json")] } });
  expect(await screen.findByText("Choose an output layout file exported from Saved output layouts.")).toBeTruthy();
});

it("lists a layout that a spare computer kit adds while the list is open", async () => {
  const { writeLayouts } = await import("@/song/audio/output-layouts");
  const { SAVED_SETUPS_EVENT } = await import("@/song/performance/spare-kit");
  render(<OutputLayouts config={config} devices={[]} locked={false} apply={vi.fn()} />);
  writeLayouts([{ name: "Friday (show computer)", config }]);
  window.dispatchEvent(new Event(SAVED_SETUPS_EVENT));
  expect(await screen.findByRole("option", { name: "Friday (show computer)" })).toBeTruthy();
});
