// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";

/* On Windows, Defender or an indexer can hold a file or folder we just wrote. The next rename whose name matches fails once, as it would there. */
const lock = vi.hoisted(() => ({ matches: null as ((from: string, to: string) => boolean) | null }));
vi.mock("node:fs/promises", async (original) => {
  const fs = await original<typeof import("node:fs/promises")>();
  return {
    ...fs,
    rename: async (from: string, to: string) => {
      if (lock.matches?.(from, to)) {
        lock.matches = null;
        throw Object.assign(new Error("EPERM: operation not permitted, rename"), { code: "EPERM" });
      }
      return fs.rename(from, to);
    },
  };
});
import { SongLibraryStore } from "./song-library-store";
import { flacSong, readSaved, saveFlacSong } from "./song-library-fixtures";

const pdf = (text: string) => new TextEncoder().encode(`%PDF-1.4\n% ${text}\n%%EOF\n`);
let temp: string, root: string, archive: string, store: SongLibraryStore, id: string;
beforeEach(async () => {
  temp = await mkdtemp(join(tmpdir(), "vltn-library-locks-"));
  root = join(temp, "library");
  archive = join(temp, "library.tar.gz");
  store = new SongLibraryStore(root);
  const song = await flacSong();
  await saveFlacSong(store, song);
  id = song.song.id;
});
afterEach(async () => {
  lock.matches = null;
  await rm(temp, { recursive: true, force: true });
});

it("finishes a backup whose file is locked for a moment", async () => {
  lock.matches = (_from, to) => to === archive;
  await store.exportBackup(archive);
  expect(lock.matches).toBeNull();
  expect(await new SongLibraryStore(join(temp, "restored")).restoreBackup(archive)).toEqual({ songs: 1, playlists: 0 });
});

it("finishes a restore whose song folder is locked for a moment", async () => {
  await store.exportBackup(archive);
  const target = join(temp, "restored");
  lock.matches = (_from, to) => join(target, basename(to)) === to && basename(to) !== "library.json";
  expect(await new SongLibraryStore(target).restoreBackup(archive)).toEqual({ songs: 1, playlists: 0 });
  expect(lock.matches).toBeNull();
});

it("keeps the old PDF chart when it was locked for a moment and the new one cannot be saved", async () => {
  await store.attachChart(id, pdf("first"));
  lock.matches = (from) => basename(from) === "chart.pdf";
  const publish = vi.spyOn(store as unknown as { publish(index: unknown): Promise<void> }, "publish").mockRejectedValueOnce(new Error("Disk full"));
  await expect(store.attachChart(id, pdf("second"))).rejects.toThrow("Disk full");
  publish.mockRestore();
  expect(lock.matches).toBeNull();
  expect(new TextDecoder().decode(await readSaved(root, id, "chart.pdf"))).toContain("first");
});
