import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { SongLibraryPanel } from "./SongLibraryPanel";
import { useSongLibrary } from "@/song/library";
import { useSong } from "@/song/store";
import { emptyLibrary } from "@shared/song-library";
const api = vi.hoisted(() => ({ index: vi.fn(), exportBackup: vi.fn(), inspectBackup: vi.fn(), restoreBackup: vi.fn(), onTransferProgress: vi.fn() }));
vi.mock("@/host", () => ({ host: { song: { library: api } } }));
vi.mock("@/song/stems/engine", () => ({ separateStems: vi.fn() }));
beforeEach(() => {
  vi.clearAllMocks();
  api.index.mockResolvedValue(emptyLibrary());
  api.exportBackup.mockResolvedValue(null);
  api.inspectBackup.mockResolvedValue(null);
  api.restoreBackup.mockResolvedValue(null);
  api.onTransferProgress.mockReturnValue(vi.fn());
  useSong.setState({ source: null, stems: null, status: { kind: "idle" } });
  useSongLibrary.setState({ index: emptyLibrary(), busy: false, error: "", notice: "", transfer: "" });
});
afterEach(cleanup);

/** Opens the list toolbar's Library… menu, which holds the backup actions. */
const openLibraryMenu = () => fireEvent.keyDown(screen.getByRole("button", { name: /Library…/ }), { key: "Enter" });
it("offers non-destructive restore on an empty library and cancels cleanly through the real store", async () => {
  await act(async () => {
    render(<SongLibraryPanel onPick={vi.fn()} />);
  });
  openLibraryMenu();
  expect(screen.getByRole("menuitem", { name: "Export library backup…" }).getAttribute("aria-disabled")).toBe("true");
  await act(async () => {
    fireEvent.click(screen.getByRole("menuitem", { name: "Restore backup…" }));
  });
  expect(api.inspectBackup).toHaveBeenCalledTimes(1);
  expect(api.restoreBackup).not.toHaveBeenCalled();
  expect(screen.getByText("Backup restore cancelled.")).toBeTruthy();
});
it("offers to skip songs that are already in the library", async () => {
  api.inspectBackup.mockResolvedValue({ fileName: "set.tar.gz", songs: 3, playlists: 1, duplicates: 2 });
  api.restoreBackup.mockResolvedValue({ songs: 1, playlists: 1, skipped: 2, fileName: "set.tar.gz" });
  await act(async () => {
    render(<SongLibraryPanel onPick={vi.fn()} />);
  });
  openLibraryMenu();
  await act(async () => {
    fireEvent.click(screen.getByRole("menuitem", { name: "Restore backup…" }));
  });
  expect(screen.getByText("Review backup before restoring")).toBeTruthy();
  await act(async () => {
    fireEvent.click(screen.getByText("Restore and reuse identical songs"));
  });
  expect(api.restoreBackup).toHaveBeenCalledWith("skip", false);
});

async function restoreWithPedals(current: string[]) {
  api.inspectBackup.mockResolvedValue({ fileName: "set.tar.gz", songs: 1, playlists: 1, duplicates: 0, pedalSettings: { current, incoming: ["valeton-gp180"] } });
  api.restoreBackup.mockResolvedValue({ songs: 1, playlists: 1, skipped: 0, fileName: "set.tar.gz" });
  await act(async () => {
    render(<SongLibraryPanel onPick={vi.fn()} />);
  });
  openLibraryMenu();
  await act(async () => {
    fireEvent.click(screen.getByRole("menuitem", { name: "Restore backup…" }));
  });
  const box = screen.getByRole("checkbox", { name: "Add missing pedal settings" }) as HTMLInputElement;
  const checked = box.checked;
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Restore backup" }));
  });
  return checked;
}
it("adds the backup's pedal settings by default on a computer that has none", async () => {
  expect(await restoreWithPedals([])).toBe(true);
  expect(api.restoreBackup).toHaveBeenCalledWith("copy", true);
});
it("leaves the pedal settings box unticked when this computer already has pedal settings", async () => {
  expect(await restoreWithPedals(["boss-sy200"])).toBe(false);
  expect(api.restoreBackup).toHaveBeenCalledWith("copy", false);
});

it("opens on the song list: no save card or backup card above it, and the save bar only for an unsaved song", async () => {
  await act(async () => {
    render(<SongLibraryPanel onPick={vi.fn()} />);
  });
  expect(screen.queryByText("Save the current song")).toBeNull();
  expect(screen.queryByText("Portable library backup")).toBeNull();
  expect(screen.queryByLabelText("Song title")).toBeNull();
  expect(screen.getByLabelText("Saved songs")).toBeTruthy();
  const audio = { sampleRate: 8000, channels: [new Float32Array(8)] };
  act(() => useSong.setState({ source: { name: "new song.wav", audio, bits: 16 }, stems: { source: audio } }));
  expect((screen.getByLabelText("Song title") as HTMLInputElement).value).toBe("new song");
  expect(screen.getByRole("button", { name: "Save song to library" })).toBeTruthy();
});

it("offers a single save action for a new song and can send it to a chosen set", async () => {
  const saveForSet = vi.spyOn(useSongLibrary.getState(), "saveForSet").mockResolvedValue(undefined);
  const audio = { sampleRate: 8000, channels: [new Float32Array(8)] };
  useSong.setState({ source: { name: "demo.wav", audio, bits: 16 } });
  try {
    await act(async () => { render(<SongLibraryPanel onPick={vi.fn()} />); });
    fireEvent.change(screen.getByLabelText("Add to set"), { target: { value: "new" } });
    expect((screen.getByRole("button", { name: "Save and add to set" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("New set name"), { target: { value: "First set" } });
    fireEvent.click(screen.getByRole("button", { name: "Save and add to set" }));
    expect(saveForSet).toHaveBeenCalledWith("demo", "", { name: "First set" });
  } finally {
    saveForSet.mockRestore();
  }
});
