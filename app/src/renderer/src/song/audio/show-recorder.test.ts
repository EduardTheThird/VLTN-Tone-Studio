import { describe, expect, it, vi } from "vitest";
import type { RecordingsApi } from "@shared/host/recordings";
import { ShowRecorder, takeName, type ShowRecorderState } from "./show-recorder";

function fakeApi(fail = false) {
  const appended: Uint8Array[] = [];
  const api: RecordingsApi = {
    start: vi.fn(async () => "id-1"),
    append: vi.fn(async (_id: string, bytes: Uint8Array) => {
      if (fail) throw new Error("disk full");
      appended.push(bytes);
    }),
    finish: vi.fn(async () => "/recordings/01 Insomnia.wav"),
    cancel: vi.fn(async () => undefined),
    reveal: vi.fn(async () => undefined),
  };
  return { api, appended };
}

const block = (frames: number, channels = 2) => ({ time: 0, samples: Array.from({ length: channels }, () => new Float32Array(frames).fill(0.1)) });

describe("ShowRecorder", () => {
  it("streams each block as interleaved 24-bit PCM and finishes the take", async () => {
    const { api, appended } = fakeApi();
    const states: ShowRecorderState[] = [];
    const recorder = new ShowRecorder(api, 48000, 2, (s) => states.push(s));
    recorder.begin("01 Insomnia", { song: "Insomnia" });
    recorder.write(block(480));
    recorder.write(block(480, 1)); // a missing channel is filled with silence, so frames stay whole
    expect(await recorder.end()).toBe("/recordings/01 Insomnia.wav");
    expect(appended.map((b) => b.byteLength)).toEqual([480 * 2 * 3, 480 * 2 * 3]);
    expect(api.start).toHaveBeenCalledWith("01 Insomnia", { sampleRate: 48000, channels: 2 }, { song: "Insomnia" });
    expect(states.at(-2)).toEqual({ kind: "recording", name: "01 Insomnia", seconds: 0.02 });
    expect(states.at(-1)).toEqual({ kind: "idle" });
    expect(recorder.recording).toBe(false);
  });

  it("stops and discards a take when a write fails, and says why", async () => {
    const { api } = fakeApi(true);
    const states: ShowRecorderState[] = [];
    const recorder = new ShowRecorder(api, 48000, 2, (s) => states.push(s));
    recorder.begin("Burn", {});
    recorder.write(block(10));
    await new Promise((r) => setTimeout(r, 0));
    expect(await recorder.end()).toBeNull();
    expect(api.cancel).toHaveBeenCalled();
    expect(states).toContainEqual({ kind: "error", message: "Recording stopped: disk full" });
  });

  it("ignores blocks while no take is open", () => {
    const { api } = fakeApi();
    new ShowRecorder(api, 48000, 2, () => undefined).write(block(10));
    expect(api.append).not.toHaveBeenCalled();
  });
});

it("numbers takes by their place in the set", () => {
  expect(takeName("Confession", 2)).toBe("03 Confession");
  expect(takeName("Confession")).toBe("Confession");
});
