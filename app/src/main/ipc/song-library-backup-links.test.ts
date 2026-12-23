// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { SongLibraryStore } from "./song-library-store";
import { flacSong, readSaved, saveFlacSong } from "./song-library-fixtures";

/* A set export on a drive without hard links (exFAT/FAT, some network folders): every link() fails with the code set here. */
const linkError = vi.hoisted(() => ({ code: "EXDEV" }));
vi.mock("node:fs/promises", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:fs/promises")>();
  return {
    ...actual,
    link: vi.fn(async () => {
      throw Object.assign(new Error(`${linkError.code}: link not allowed`), { code: linkError.code });
    }),
  };
});

let temp: string, root: string, archive: string, store: SongLibraryStore;
beforeEach(async () => {
  temp = await mkdtemp(join(tmpdir(), "vltn-backup-links-"));
  root = join(temp, "library");
  archive = join(temp, "set.tar.gz");
  store = new SongLibraryStore(root);
});
afterEach(async () => {
  await rm(temp, { recursive: true, force: true });
});

async function savedSet() {
  const song = await flacSong(1);
  await saveFlacSong(store, song);
  const playlistId = randomUUID();
  await store.playlists([{ id: playlistId, name: "Tour set", songs: [song.song.id] }]);
  return { song, playlistId };
}

it.each(["EXDEV", "EPERM", "ENOTSUP", "EMLINK", "EISDIR", "ENOSYS"])("copies the set's files when hard links fail with %s", async (code) => {
  linkError.code = code;
  const { song, playlistId } = await savedSet();
  expect(await store.exportBackup(archive, undefined, { playlistId, dependencies: {} })).toEqual({ songs: 1, playlists: 1 });
  expect(await readdir(root)).not.toEqual(expect.arrayContaining([expect.stringMatching(/^\.export-/)]));
  const restoredRoot = join(temp, "restored");
  const restored = new SongLibraryStore(restoredRoot);
  expect(await restored.restoreBackup(archive, undefined, "copy")).toEqual({ songs: 1, playlists: 1 });
  const id = (await restored.index()).songs[0].id;
  expect(Buffer.from(await readSaved(restoredRoot, id, "source.flac"))).toEqual(Buffer.from(await readSaved(root, song.song.id, "source.flac")));
});

it("still fails the export for a link error that a copy would not fix", async () => {
  linkError.code = "EACCES";
  const { playlistId } = await savedSet();
  await expect(store.exportBackup(archive, undefined, { playlistId, dependencies: {} })).rejects.toThrow(/EACCES/);
  await expect(readFile(archive)).rejects.toThrow();
  expect(await readdir(root)).not.toEqual(expect.arrayContaining([expect.stringMatching(/^\.export-/)]));
});
