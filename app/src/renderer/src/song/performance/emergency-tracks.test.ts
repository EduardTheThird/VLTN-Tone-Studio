import { describe, expect, it } from "vitest";
import { encodeWav } from "../wav";
import type { PcmAudio } from "../types";
import {
  EMERGENCY_CEILING,
  checkWritten,
  cueCard,
  emergencyFileNames,
  emergencyFolderName,
  fitUnderCeiling,
  mixDown,
  readWav,
  routeTracks,
  type MixInput,
} from "./emergency-tracks";

const RATE = 1000;
const constant = (value: number, frames: number, channels = 2): PcmAudio => ({
  sampleRate: RATE,
  channels: Array.from({ length: channels }, () => new Float32Array(frames).fill(value)),
});
const input = (patch: Partial<MixInput>): MixInput => ({
  stems: {},
  keys: [],
  gains: {},
  pans: {},
  rate: 1,
  fadeIn: 0,
  fadeOut: 0,
  gain: 1,
  ...patch,
});

describe("routeTracks", () => {
  it("keeps only Main tracks and leaves out the click bus, the aux sends and a click-like name on Main", () => {
    const { kept, left } = routeTracks([
      { key: "drums", name: "Drums", bus: "main" },
      { key: "click", name: "Click", bus: "click" },
      { key: "keys", name: "Keys", bus: "aux1" },
      { key: "guide", name: "Guide vocal", bus: "main" },
      { key: "bass", name: "Bass", bus: "main" },
    ]);
    expect(kept).toEqual(["drums", "bass"]);
    expect(left).toEqual([
      { key: "click", name: "Click", reason: "on the Click bus" },
      { key: "keys", name: "Keys", reason: "on the Aux 1 bus" },
      { key: "guide", name: "Guide vocal", reason: "named like a click or guide" },
    ]);
  });
});

describe("mixDown", () => {
  it("adds the kept tracks at their gains and leaves the others out", () => {
    const { audio, peak } = mixDown(
      input({ stems: { a: constant(0.25, 10), b: constant(0.25, 10), c: constant(0.5, 10) }, keys: ["a", "b"], gains: { a: 1, b: 0.5, c: 1 } }),
    );
    expect(audio.channels).toHaveLength(2);
    expect(audio.channels[0][3]).toBeCloseTo(0.375);
    expect(audio.channels[1][3]).toBeCloseTo(0.375);
    expect(peak).toBeCloseTo(0.375);
  });

  it("pans a mono track with the player's equal-power law", () => {
    const centre = mixDown(input({ stems: { a: constant(1, 4, 1) }, keys: ["a"], gains: { a: 1 } }));
    expect(centre.audio.channels[0][0]).toBeCloseTo(Math.SQRT1_2);
    expect(centre.audio.channels[1][0]).toBeCloseTo(Math.SQRT1_2);
    const hardLeft = mixDown(input({ stems: { a: constant(1, 4, 1) }, keys: ["a"], gains: { a: 1 }, pans: { a: -1 } }));
    expect(hardLeft.audio.channels[0][0]).toBeCloseTo(1);
    expect(hardLeft.audio.channels[1][0]).toBeCloseTo(0);
  });

  it("moves a stereo track's other side across when it is panned", () => {
    const stereo: PcmAudio = { sampleRate: RATE, channels: [new Float32Array([0.2]), new Float32Array([0.4])] };
    const left = mixDown(input({ stems: { a: stereo }, keys: ["a"], gains: { a: 1 }, pans: { a: -1 } }));
    expect(left.audio.channels[0][0]).toBeCloseTo(0.6);
    expect(left.audio.channels[1][0]).toBeCloseTo(0);
  });

  it("cuts at the trims, which are in song seconds and divided by the rate the stems were rendered at", () => {
    const { audio } = mixDown(input({ stems: { a: constant(0.5, 2000) }, keys: ["a"], gains: { a: 1 }, rate: 2, trimStart: 1, trimEnd: 3 }));
    // Two seconds of song at double speed are one second of file.
    expect(audio.channels[0]).toHaveLength(1000);
  });

  it("takes the length from the longest track, kept or not, as the player does", () => {
    const { audio } = mixDown(input({ stems: { a: constant(0.5, 10), ring: constant(0.5, 30) }, keys: ["a"], gains: { a: 1 } }));
    expect(audio.channels[0]).toHaveLength(30);
    expect(audio.channels[0][20]).toBe(0);
  });

  it("ramps the fades in and out", () => {
    const { audio } = mixDown(input({ stems: { a: constant(1, 1000) }, keys: ["a"], gains: { a: 1 }, fadeIn: 0.1, fadeOut: 0.1 }));
    expect(audio.channels[0][0]).toBe(0);
    expect(audio.channels[0][50]).toBeCloseTo(0.5);
    expect(audio.channels[0][500]).toBeCloseTo(1);
    expect(audio.channels[0][999]).toBe(0);
  });

  it("gives a silent file when every kept track is muted", () => {
    const { audio, peak } = mixDown(input({ stems: { a: constant(0.5, 10) }, keys: ["a"], gains: { a: 0 } }));
    expect(audio.channels[0]).toHaveLength(10);
    expect(peak).toBe(0);
  });

  it("refuses tracks at different sample rates", () => {
    expect(() => mixDown(input({ stems: { a: constant(0.5, 10), b: { ...constant(0.5, 10), sampleRate: 2000 } }, keys: ["a"] }))).toThrow(
      "different sample rates",
    );
  });
});

describe("fitUnderCeiling", () => {
  it("turns a mix that would clip down as a whole, and leaves one that fits alone", () => {
    const loud = constant(1.5, 4);
    const db = fitUnderCeiling(loud, 1.5);
    expect(db).toBeCloseTo(-20 * Math.log10(EMERGENCY_CEILING / 1.5));
    expect(loud.channels[0][0]).toBeCloseTo(EMERGENCY_CEILING);
    const quiet = constant(0.5, 4);
    expect(fitUnderCeiling(quiet, 0.5)).toBe(0);
    expect(quiet.channels[0][0]).toBe(0.5);
  });
});

describe("readWav and checkWritten", () => {
  it("reads back what the encoder wrote, without the app's decoder", () => {
    const audio = constant(0.5, 100);
    for (const bits of [16, 24] as const) {
      const read = readWav(encodeWav(audio, bits));
      expect(read).toMatchObject({ channels: 2, sampleRate: RATE, bits, frames: 100 });
      expect(read.peak).toBeCloseTo(0.5, 3);
    }
    expect(checkWritten(encodeWav(audio), { frames: 100, sampleRate: RATE })).toBeNull();
  });

  it("names what is wrong with a file that does not match", () => {
    const bytes = encodeWav(constant(0.5, 100));
    expect(checkWritten(bytes, { frames: 99, sampleRate: RATE })).toBe("Its length does not match the mix.");
    expect(checkWritten(bytes, { frames: 100, sampleRate: 44100 })).toBe("It is at 1000 Hz, not 44100 Hz.");
    expect(checkWritten(encodeWav(constant(0.5, 10, 1)), { frames: 10, sampleRate: RATE })).toBe("It has 1 channels, not 2.");
    expect(checkWritten(encodeWav(constant(1, 10)), { frames: 10, sampleRate: RATE })).toBe("It clips.");
    expect(checkWritten(new Uint8Array(20), { frames: 0, sampleRate: RATE })).toBe("The file is not a WAV file.");
  });
});

describe("names", () => {
  it("numbers each entry, so a song played twice gets two files", () => {
    expect(emergencyFileNames(["Insomnia", "Wake up", "Insomnia"])).toEqual(["01 Insomnia.wav", "02 Wake up.wav", "03 Insomnia.wav"]);
    expect(emergencyFileNames(["A/B: live?"])).toEqual(["01 A_B_ live_.wav"]);
  });

  it("dates the folder", () => {
    expect(emergencyFolderName("Friday set", new Date(2026, 11, 16, 21, 5))).toBe("Friday set emergency tracks 2026-12-16 2105");
  });
});

describe("cueCard", () => {
  it("lists each file with its sound, drums, what was left out and any warning", () => {
    const text = cueCard("Friday set", new Date(2026, 11, 16, 21, 5), [
      {
        file: "01 Insomnia.wav",
        title: "Insomnia",
        seconds: 222,
        playing: "E · track pitch +2",
        patch: "Lead 12",
        drums: { heard: "generated", insteadOfPedal: true },
        left: [{ key: "click", name: "Click", reason: "on the Click bus" }],
        turnedDownDb: 1.24,
        silent: false,
      },
      { file: "02 Insomnia.wav", title: "Insomnia", seconds: 60, playing: "", drums: null, left: [], turnedDownDb: 0, silent: true, sameAs: "01" },
    ]);
    expect(text).toContain("Friday set · emergency tracks · made 2026-12-16 21:05");
    expect(text).toContain("Nothing starts by itself.");
    expect(text).toContain("01 Insomnia  [3:42 · E · track pitch +2]");
    expect(text).toContain("Sound: Lead 12.");
    expect(text).toContain("Drums: the generated drums, in place of the pedal's drums.");
    expect(text).toContain("Left out: Click (on the Click bus).");
    expect(text).toContain("Turned down 1.2 dB so it does not clip.");
    expect(text).toContain("02 Insomnia  [1:00]");
    expect(text).toContain("Sound: choose it by hand.");
    expect(text).toContain("The same song as 01.");
    expect(text).toContain("This file is silent");
  });
});
