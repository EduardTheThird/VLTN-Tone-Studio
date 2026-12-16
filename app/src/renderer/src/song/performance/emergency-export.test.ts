import { describe, expect, it, vi } from "vitest";
import type { LibrarySong, Playlist } from "@shared/song-library";
import type { ExportSong } from "../library";
import { readWav } from "./emergency-tracks";
import { CUE_CARD_NAME, makeEmergencyTracks } from "./emergency-export";

vi.mock("../library", () => ({ loadSongForExport: vi.fn() }));
vi.mock("@/host", () => ({ host: { song: { saveFolder: vi.fn() } } }));

const RATE = 1000;
const song = (id: string, title: string): LibrarySong => ({ id, title, settings: {} }) as unknown as LibrarySong;
const stereo = (value: number, frames = 100) => ({ sampleRate: RATE, channels: [new Float32Array(frames).fill(value), new Float32Array(frames).fill(value)] });
const loaded = (patch: Partial<ExportSong> = {}): ExportSong => ({
  title: "",
  settings: {},
  stems: { drums: stereo(0.4), click: stereo(0.9) },
  routes: [
    { key: "drums", name: "Drums", bus: "main" },
    { key: "click", name: "Click", bus: "click" },
  ],
  gains: { drums: 1, click: 1 },
  pans: {},
  rate: 1,
  shape: {},
  gain: 1,
  drums: { plays: "generated", choice: "pedal" },
  ...patch,
});
const playlist = (songs: string[], patch: Partial<Playlist> = {}): Playlist => ({ id: "p", name: "Friday set", songs, ...patch });

/** A saveFolder that keeps what it is given, as the desktop app writes it. */
function recorder() {
  const written: Record<string, Uint8Array> = {};
  const save = vi.fn(async (folder: string, names: string[], _title: string, next: (i: number) => Promise<Uint8Array | null>) => {
    for (let i = 0; i < names.length; i++) {
      const bytes = await next(i);
      if (!bytes) return null;
      written[names[i]] = bytes;
    }
    return `/music/${folder}`;
  });
  return { save, written };
}

describe("makeEmergencyTracks", () => {
  it("writes one checked WAV for each entry and the cue card last, into a dated folder", async () => {
    const { save, written } = recorder();
    const songs = [song("a", "Insomnia"), song("b", "Wake up")];
    const where = await makeEmergencyTracks(playlist(["a", "b", "a"], { overrides: [{ unplugged: { patch: "Lead 12" } }, null, null] }), songs, {
      now: new Date(2026, 11, 16, 21, 5),
      load: async () => loaded(),
      save,
    });
    expect(where).toBe("/music/Friday set emergency tracks 2026-12-16 2105");
    expect(save.mock.calls[0][1]).toEqual(["01 Insomnia.wav", "02 Wake up.wav", "03 Insomnia.wav", CUE_CARD_NAME]);
    // The file is read back without the app's decoder: the click is left out, so only the drums are in it.
    const first = readWav(written["01 Insomnia.wav"]);
    expect(first).toMatchObject({ channels: 2, sampleRate: RATE, frames: 100 });
    expect(first.peak).toBeCloseTo(0.4, 3);
    const card = new TextDecoder().decode(written[CUE_CARD_NAME]);
    expect(card).toContain("Sound: Lead 12.");
    expect(card).toContain("Drums: the generated drums, in place of the pedal's drums.");
    expect(card).toContain("Left out: Click (on the Click bus).");
    expect(card).toContain("03 Insomnia  [0:00]");
    expect(card).toContain("The same song as 01.");
  });

  it("turns a loud song down and says so on the card", async () => {
    const { save, written } = recorder();
    await makeEmergencyTracks(playlist(["a"]), [song("a", "Loud")], { load: async () => loaded({ gains: { drums: 3, click: 1 } }), save });
    expect(readWav(written["01 Loud.wav"]).peak).toBeLessThan(0.99);
    expect(new TextDecoder().decode(written[CUE_CARD_NAME])).toMatch(/Turned down \d+\.\d dB so it does not clip\./);
  });

  it("flags a silent song", async () => {
    const { save, written } = recorder();
    await makeEmergencyTracks(playlist(["a"]), [song("a", "Quiet")], { load: async () => loaded({ gains: { drums: 0, click: 1 } }), save });
    expect(new TextDecoder().decode(written[CUE_CARD_NAME])).toContain("This file is silent");
  });

  it("stops between songs when it is cancelled, so the folder is never finished", async () => {
    const { save, written } = recorder();
    const controller = new AbortController();
    const where = await makeEmergencyTracks(playlist(["a", "b"]), [song("a", "One"), song("b", "Two")], {
      signal: controller.signal,
      load: async () => {
        controller.abort();
        return loaded();
      },
      save,
    });
    expect(where).toBeNull();
    expect(Object.keys(written)).toEqual([]);
  });

  it("fails the whole export when a song cannot be loaded, and refuses an entry that is no longer saved", async () => {
    const { save } = recorder();
    await expect(
      makeEmergencyTracks(playlist(["a"]), [song("a", "Broken")], { load: async () => Promise.reject(new Error("Missing or damaged audio: Bass.")), save }),
    ).rejects.toThrow("Missing or damaged audio");
    await expect(makeEmergencyTracks(playlist(["a", "gone"]), [song("a", "One")], { save })).rejects.toThrow("Entry 2 of the playlist is no longer in the library.");
    expect(save).toHaveBeenCalledTimes(1);
  });
});
