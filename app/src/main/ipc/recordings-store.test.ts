import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { interleave24 } from "@shared/host/recordings";
import { RecordingStore, validFormat } from "./recordings-store";

let root: string;
const day = new Date(2026, 10, 30, 20, 0, 0);
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "recordings-"));
});
afterEach(() => rm(root, { recursive: true, force: true }));

describe("RecordingStore", () => {
  it("streams blocks into a WAV whose header is corrected on finish", async () => {
    const store = new RecordingStore(root, () => day);
    const id = await store.start("01 Insomnia", { sampleRate: 48000, channels: 2 }, { song: "Insomnia", songPosition: 0 });
    await store.append(id, interleave24([new Float32Array([0.5, -0.5]), new Float32Array([0, 1])]));
    await store.append(id, interleave24([new Float32Array([0.25]), new Float32Array([-1])]));
    const path = await store.finish(id);
    expect(path).toBe(join(root, "2026-11-30", "01 Insomnia.wav"));
    const bytes = await readFile(path);
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    expect(bytes.byteLength).toBe(44 + 3 * 2 * 3);
    expect(view.getUint32(40, true)).toBe(18);
    expect(view.getUint32(4, true)).toBe(36 + 18);
    expect(view.getUint16(22, true)).toBe(2);
    expect(view.getUint16(34, true)).toBe(24);
    // The first sample, 0.5, as little-endian 24-bit.
    expect([bytes[44], bytes[45], bytes[46]]).toEqual([0x00, 0x00, 0x40]);
    expect(JSON.parse(await readFile(join(root, "2026-11-30", "01 Insomnia.json"), "utf8"))).toMatchObject({ song: "Insomnia", format: { channels: 2 } });
  });

  it("never overwrites an earlier take, and cancel removes the file", async () => {
    const store = new RecordingStore(root, () => day);
    const first = await store.start("Burn", { sampleRate: 44100, channels: 1 });
    await store.finish(first);
    const second = await store.start("Burn", { sampleRate: 44100, channels: 1 });
    expect(await readdir(join(root, "2026-11-30"))).toContain("Burn (2).wav");
    await store.cancel(second);
    expect(await readdir(join(root, "2026-11-30"))).toEqual(["Burn.wav"]);
  });

  it("refuses partial frames, unknown ids and bad formats", async () => {
    const store = new RecordingStore(root, () => day);
    const id = await store.start("../../escape", { sampleRate: 48000, channels: 2 });
    await expect(store.append(id, new Uint8Array(5))).rejects.toThrow("whole frames");
    await expect(store.append("nope", new Uint8Array(6))).rejects.toThrow("not open");
    expect((await store.finish(id)).startsWith(join(root, "2026-11-30"))).toBe(true);
    expect(validFormat({ sampleRate: 48000, channels: 8 })).toBe(true);
    expect(validFormat({ sampleRate: 1, channels: 8 })).toBe(false);
    expect(validFormat({ sampleRate: 48000, channels: 0 })).toBe(false);
  });
});
