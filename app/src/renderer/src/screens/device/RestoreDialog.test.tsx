import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const runBackupNow = vi.hoisted(() => vi.fn());
vi.mock("@/host", () => ({
  host: { files: {}, app: { getSettings: async () => ({ backupBeforeWrite: false }), setProgress: async () => {} }, onEvent: () => () => {} },
}));
vi.mock("@/app/notify", () => ({ notifySuccess: vi.fn(), notifyError: vi.fn(), describeError: (e: Error) => e.message }));
vi.mock("@/screens/library/backup-now", () => ({ runBackupNow }));
vi.mock("./CompareList", () => ({ CompareList: () => null }));
vi.mock("./compare", () => ({ classifySlots: (entries: { slot: number }[]) => entries.map(({ slot }) => ({ slot, state: "different" })), isChangedState: () => true }));

import { useDevice } from "@/state/device";
import type { RestoreSource } from "./restore";
import { RestoreDialog } from "./RestoreDialog";

const entries = [{ slot: 3, name: "Lead", prst: new Uint8Array([3]) }] as unknown as RestoreSource["entries"];
const source: RestoreSource = { title: "gp5-2026-10-07", location: "backups/gp5-2026-10-07", entries, converted: [], skipped: [] };
const restoreAll = vi.fn(async () => {});

beforeEach(() => {
  runBackupNow.mockReset();
  restoreAll.mockClear();
  useDevice.setState({ status: "connected", device: "gp5", unsavedChanges: 0, names: [], restoreAll } as never);
});
afterEach(cleanup);

const start = () => act(async () => void fireEvent.click(screen.getByRole("button", { name: "Back up and compare" })));

it("offers the restore only after a finished backup, whatever the setting for single writes says", async () => {
  runBackupNow.mockResolvedValue({ info: {}, entries });
  render(<RestoreDialog source={source} onOpenChange={() => {}} />);
  expect(screen.queryByRole("checkbox")).toBeNull();
  expect(screen.queryByRole("button", { name: /^Restore/ })).toBeNull();
  expect(runBackupNow).not.toHaveBeenCalled();
  await start();
  fireEvent.click(await screen.findByRole("button", { name: "Restore 1 slot" }));
  await waitFor(() => expect(restoreAll).toHaveBeenCalledTimes(1));
});

it("keeps the restore out of reach when the backup did not finish", async () => {
  runBackupNow.mockResolvedValueOnce(null).mockRejectedValueOnce(new Error("The disk is full."));
  render(<RestoreDialog source={source} onOpenChange={() => {}} />);
  await start();
  expect(screen.queryByRole("button", { name: /^Restore/ })).toBeNull();
  await start();
  expect(screen.getByRole("alert").textContent).toContain("The disk is full.");
  expect(screen.queryByRole("button", { name: /^Restore/ })).toBeNull();
  expect(restoreAll).not.toHaveBeenCalled();
});
