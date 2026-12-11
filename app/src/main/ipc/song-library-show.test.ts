// @vitest-environment node
import { createHash, randomUUID } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { encodeFlac } from "@shared/flac";
import { flacName } from "@shared/song-library";
import { libraryFilePath, SongLibraryStore } from "./song-library-store";

it("round-trips one show with its saved audio, timing and repeated entries", async () => {
  const root = await mkdtemp(join(tmpdir(), "setlist-show-test-"));
  try {
    const source = new SongLibraryStore(join(root, "source"));
    const targetRoot = join(root, "target");
    const target = new SongLibraryStore(targetRoot);
    const track = flacName("source");
    const bytes = await encodeFlac({ sampleRate: 44100, channels: [new Float32Array(44100)] });
    async function save(title: string) {
      const id = randomUUID();
      const token = await source.begin({
        id, title, artist: "", sourceName: "test.wav", duration: 1,
        updated: "2026-12-01T12:00:00Z", settings: { ":options": "{\"trimStart\":0.1}" },
        audio: [{ name: "source", file: track, codec: "flac", frames: 44100, sampleRate: 44100, channels: 1,
          bytes: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex") }],
      });
      await source.write(token, track, bytes);
      await source.commit(token);
      return id;
    }
    const included = await save("Included");
    const excluded = await save("Excluded");
    const show = { id: randomUUID(), name: "One show", songs: [included, included],
      overrides: [null, { stageNote: "Hold" }], times: { crewCall: "19:30" } };
    await source.playlists([show, { id: randomUUID(), name: "Another show", songs: [excluded] }]);
    const archive = join(root, "show.tar.gz");
    expect(await source.exportBackup(archive, undefined, { playlistId: show.id, dependencies: {} })).toEqual({ songs: 1, playlists: 1 });
    expect(await target.inspectBackup(archive)).toEqual({ songs: 1, playlists: 1, duplicates: 0 });
    expect(await target.restoreBackup(archive)).toMatchObject({ songs: 1, playlists: 1 });
    const restored = await target.index();
    expect(restored.songs.map(({ title }) => title)).toEqual(["Included"]);
    const song = restored.songs[0];
    expect(restored.playlists[0]).toMatchObject({ name: show.name, songs: [song.id, song.id], overrides: show.overrides, times: show.times });
    expect(song.settings[":options"]).toBe("{\"trimStart\":0.1}");
    const urls = await target.audioUrls(song.id);
    const url = Object.values(urls)[0];
    const path = libraryFilePath(targetRoot, url);
    expect(path).toBeTruthy();
    expect(await readFile(path!)).toEqual(Buffer.from(bytes));
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
