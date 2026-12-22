import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const files = vi.hoisted(() => ({ addPresets: vi.fn() }));
const settings = vi.hoisted(() => ({ backupBeforeWrite: false }));
vi.mock("@/host", () => ({
  host: { files, app: { getSettings: async () => settings, setSettings: async () => settings, setProgress: async () => {} }, onEvent: () => () => {} },
}));
vi.mock("@/app/notify", () => ({ notifySuccess: vi.fn(), notifyError: vi.fn(), describeError: (e: Error) => e.message }));

import { useDevice } from "@/state/device";
import { BulkWriteDialog, type BulkPlan } from "./BulkWriteDialog";
import { useLibrary } from "./store";

const order: string[] = [];
const body = (slot: number) => new Uint8Array([slot]);
const plan: BulkPlan = {
  title: "Swap slots?",
  description: "Both change.",
  action: "Swap",
  steps: [
    { slot: 1, from: 2 },
    { slot: 2, from: 1 },
  ],
  doneTitle: "Swapped",
};

beforeEach(() => {
  order.length = 0;
  files.addPresets.mockReset().mockImplementation(async () => void order.push("backup"));
  useLibrary.setState({ setBody: () => {} });
  useDevice.setState({
    status: "connected",
    device: "gp5",
    slot: null,
    saved: null,
    unsavedChanges: 0,
    names: ["Clean", "Lead", "Crunch"].map((name, slot) => ({ slot, name })),
    readPreset: async (slot: number) => (order.push(`read ${slot}`), body(slot)),
    writePreset: async (slot: number) => void order.push(`write ${slot}`),
  } as never);
});
afterEach(cleanup);

const swap = async (label = "Swap") => act(async () => void fireEvent.click(screen.getByRole("button", { name: label })));

it("saves the replaced slots before the first write, also with the setting for single writes off", async () => {
  render(<BulkWriteDialog plan={plan} onOpenChange={() => {}} />);
  expect(screen.queryByRole("checkbox")).toBeNull();
  await swap();
  await waitFor(() => expect(order).toEqual(["read 1", "read 2", "backup", "write 1", "write 2"]));
  expect(files.addPresets.mock.calls[0][1].map((p: { name: string; prst: Uint8Array }) => [p.name, p.prst[0]])).toEqual([["Lead", 1], ["Crunch", 2]]);
});

it("writes nothing when the backup cannot be saved, and saves it on the retry", async () => {
  files.addPresets.mockRejectedValueOnce(new Error("The disk is full."));
  render(<BulkWriteDialog plan={plan} onOpenChange={() => {}} />);
  await swap();
  expect((await screen.findByRole("alert")).textContent).toContain("The disk is full.");
  expect(order.filter((o) => o.startsWith("write"))).toEqual([]);
  await swap("Retry");
  await waitFor(() => expect(order.slice(2)).toEqual(["backup", "write 1", "write 2"]));
});

it("writes nothing when a replaced slot cannot be read", async () => {
  useDevice.setState({ readPreset: async (slot: number) => (slot === 2 ? Promise.reject(new Error("No reply.")) : body(slot)) } as never);
  render(<BulkWriteDialog plan={plan} onOpenChange={() => {}} />);
  await swap();
  await screen.findByRole("alert");
  expect(order).toEqual([]);
});
