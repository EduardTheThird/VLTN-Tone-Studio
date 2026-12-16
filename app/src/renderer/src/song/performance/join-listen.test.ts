import { describe, expect, it, vi } from "vitest";
import type { ExportSong } from "../library";
import { joinExcerpt, listenToJoin, playableSeconds } from "./join-listen";
import { planJoin, type JoinSide } from "./join-preview";

vi.mock("../library", () => ({ loadSongForExport: vi.fn() }));
vi.mock("../audio/editor-output", () => ({ editorAudioContext: vi.fn() }));

const RATE = 1000;
const stereo = (value: number, frames: number) => ({ sampleRate: RATE, channels: [new Float32Array(frames).fill(value), new Float32Array(frames).fill(value)] });
const loaded = (patch: Partial<ExportSong> = {}): ExportSong => ({
  title: "Song",
  settings: {},
  stems: { drums: stereo(0.5, 10_000), click: stereo(0.9, 10_000) },
  routes: [
    { key: "drums", name: "Drums", bus: "main" },
    { key: "click", name: "Click", bus: "click" },
  ],
  gains: { drums: 1, click: 1 },
  pans: {},
  rate: 1,
  shape: {},
  gain: 1,
  drums: null,
  ...patch,
});
const side = (entry: number, title: string, extra: Partial<JoinSide> = {}): JoinSide => ({
  entry,
  title,
  bpm: 120,
  beatsPerBar: 4,
  countInBars: 0,
  seconds: 10,
  endBehaviour: "next",
  waitsForPlay: false,
  rhythmCues: false,
  savedRhythm: false,
  preparation: null,
  drums: null,
  clock: false,
  opening: [],
  closing: [],
  ...extra,
});

describe("playableSeconds", () => {
  it("applies the trims and the speed", () => {
    expect(playableSeconds(loaded())).toBe(10);
    // Rendered at 1.25 the file is 10 s long and the song 12.5 s of song time; trimmed to 2.5 to 10.0 it plays for 6 s
    expect(playableSeconds(loaded({ rate: 1.25, shape: { trimStart: 2.5, trimEnd: 10 } }))).toBeCloseTo(6);
  });
});

describe("joinExcerpt", () => {
  it("mixes only the Main tracks of the requested end of the song", () => {
    const tail = joinExcerpt(loaded(), "end", 3);
    expect(tail.channels[0].length).toBe(3000);
    // Only the stereo drums at 0.5, centred: the click on its own bus is left out
    expect(tail.channels[0][1500]).toBeCloseTo(0.5);
    expect(joinExcerpt(loaded(), "start", 2).channels[0].length).toBe(2000);
  });

  it("keeps a fade only where the excerpt reaches the song's own edge", () => {
    const song = loaded({ shape: { fadeIn: 1, fadeOut: 1 } });
    const tail = joinExcerpt(song, "end", 3);
    expect(tail.channels[0][0]).toBeGreaterThan(0.3);
    expect(tail.channels[0][2999]).toBeLessThan(0.05);
    const head = joinExcerpt(song, "start", 3);
    expect(head.channels[0][0]).toBeLessThan(0.05);
    expect(head.channels[0][2999]).toBeGreaterThan(0.3);
  });

  it("refuses a song with no audio", () => {
    expect(() => joinExcerpt(loaded({ stems: {} }), "end", 2)).toThrow('"Song" has no audio.');
  });
});

/** An AudioContext that records what is scheduled, enough for the listen. */
function fakeContext() {
  const sources: { at: number; frames: number; onended: (() => void) | null }[] = [];
  const curves: { at: number; length: number; first: number }[] = [];
  const close = vi.fn(async () => {});
  const context = {
    currentTime: 5,
    destination: {},
    close,
    createBuffer: (_channels: number, frames: number) => ({ frames, copyToChannel: vi.fn() }),
    createGain: () => {
      const node = {
        gain: { setValueCurveAtTime: (curve: Float32Array, at: number, length: number) => curves.push({ at, length, first: curve[0] }) },
        connect: (next: unknown) => next,
      };
      return node;
    },
    createBufferSource: () => {
      const source = {
        buffer: null as null | { frames: number },
        onended: null as (() => void) | null,
        connect: (next: unknown) => next,
        start: (at: number) => sources.push({ at, frames: source.buffer!.frames, get onended() { return source.onended; } } as never),
      };
      return source;
    },
  };
  return { context: context as unknown as AudioContext, sources, curves, close };
}

describe("listenToJoin", () => {
  it("plays the two excerpts on one clock with the crossfade, and opens no MIDI", async () => {
    const fake = fakeContext();
    const load = vi.fn(async (id: string) => loaded({ title: id }));
    const join = planJoin(side(1, "A"), side(2, "B"), { crossfade: 3, armed: true });
    const listen = (await listenToJoin(join, "a", "b", { load, context: () => fake.context }))!;
    expect(load.mock.calls.map(([id]) => id)).toEqual(["a", "b"]);
    expect(fake.sources.map((s) => [s.at, s.frames])).toEqual([
      [5.1, 6000],
      [5.1 + 3, 6000],
    ]);
    // The outgoing excerpt fades out over its last 3 s; the incoming one fades in from its start
    expect(fake.curves).toEqual([
      { at: 5.1 + 3, length: 3, first: 1 },
      { at: 5.1 + 3, length: 3, first: 0 },
    ]);
    listen.stop();
    listen.stop();
    expect(fake.close).toHaveBeenCalledTimes(1);
    await listen.ended;
  });

  it("ends when the last excerpt ends", async () => {
    const fake = fakeContext();
    const join = planJoin(side(1, "A"), side(2, "B"), { crossfade: 0, armed: true });
    const listen = (await listenToJoin(join, "a", "b", { load: async () => loaded(), context: () => fake.context }))!;
    fake.sources[1].onended!();
    await listen.ended;
    expect(fake.close).toHaveBeenCalledTimes(1);
  });

  it("returns nothing when stopped while loading, and refuses a join that only happens on a skip", async () => {
    const controller = new AbortController();
    const load = vi.fn(async () => {
      controller.abort();
      return loaded();
    });
    const context = vi.fn();
    const join = planJoin(side(1, "A"), side(2, "B"), { crossfade: 0, armed: true });
    expect(await listenToJoin(join, "a", "b", { load, signal: controller.signal, context })).toBeNull();
    expect(context).not.toHaveBeenCalled();
    const loops = planJoin(side(1, "A", { endBehaviour: "loop" }), side(2, "B"), { crossfade: 0, armed: true });
    await expect(listenToJoin(loops, "a", "b", { load: async () => loaded() })).rejects.toThrow("only happens when you skip");
  });
});
