import { describe, expect, it } from "vitest";
import { encodeWav } from "@/song/wav";
import { captureFit, wavFacts, type FitInput } from "./capture-fit";

const wav = (channels: number, rate: number, frames: number) =>
  encodeWav({ sampleRate: rate, channels: Array.from({ length: channels }, () => new Float32Array(frames).fill(0.1)) }, 24);
const a2 = { architecture: "2" as const, size: "standard" as const, file: "123.nam" };
const fit = (input: Partial<FitInput>) => captureFit({ format: "nam", gear: "amp", device: "gp5", model: a2, ...input });
const texts = (input: Partial<FitInput>) => fit(input).map(({ text }) => text);

describe("what will I hear (spec 242)", () => {
  it("reads a WAV's channels, rate and length, or why it can't be read", () => {
    expect(wavFacts(wav(2, 48000, 4800))).toEqual({ channels: 2, rate: 48000, frames: 4800 });
    expect(wavFacts(new Uint8Array([1, 2, 3]))).toEqual({ error: "This file is not a WAV file." });
  });

  it("warns about a file whose name does not match what TONE3000 lists", () => {
    expect(fit({ model: { ...a2, file: "123.wav" } })[0]).toEqual({ tone: "warn", text: expect.stringContaining("named .wav, but TONE3000 lists it as a NAM capture") });
    expect(fit({ format: "ir", model: { architecture: null, size: "standard", file: "1.nam" } })[0].text).toContain("lists it as an IR");
  });

  it("stops at an unknown or unsupported topology and says nothing about the cab or level", () => {
    expect(fit({ model: { architecture: null, size: "standard" } })).toEqual([
      { tone: "stop", text: "TONE3000 lists no architecture for this model, so it can't be converted for the GP-5. Nothing is sent." },
    ]);
    expect(texts({ model: { architecture: "custom", size: "custom" } })).toEqual(["Custom captures can't be converted for the GP-5. Nothing is sent."]);
    expect(texts({ format: "aida-x" })).toEqual(["aida-x files can't be converted for the GP-5. Nothing is sent."]);
  });

  it("warns of two cabs, and of no cab, by pedal family", () => {
    expect(fit({ gear: "amp-cab", cabIr: { name: "V30" } }).find(({ text }) => text.includes("adds another"))?.tone).toBe("warn");
    expect(texts({ gear: "amp-cab" })).toContain("The capture includes its cab, so it sounds finished on its own.");
    expect(fit({ gear: "amp" }).find(({ text }) => text.startsWith("No cab"))?.tone).toBe("warn");
    expect(fit({ gear: "amp_cab", device: "gp200" }).find(({ text }) => text.includes("two cabs"))?.tone).toBe("warn");
    expect(texts({ gear: "amp", device: "gp200" })).toContain("The GP-200's CAB block plays after the SnapTone, so the patch's cab is the one you hear.");
  });

  it("says what a cab IR file loses on the way: its right channel and anything past half a second", () => {
    const lines = texts({ cabIr: { name: "V30", facts: wavFacts(wav(2, 48000, 48000)) } });
    expect(lines).toContain("It is a stereo IR. Only its left channel is used.");
    expect(lines).toContain("Only its first 500 ms of 1000 ms are used.");
    const short = texts({ cabIr: { name: "V30", facts: wavFacts(wav(1, 44100, 4410)) } });
    expect(short.filter((text) => text.startsWith("It is") || text.startsWith("Only"))).toEqual([]);
    expect(fit({ cabIr: { name: "Broken", facts: wavFacts(new Uint8Array(4)) } }).find(({ tone }) => tone === "stop")?.text).toBe("Broken can't be read: This file is not a WAV file.");
  });

  it("says the level is unknown without calibrated levels, and gives them when the file has them", () => {
    expect(texts({})).toContain("Level unknown: the capture gives no calibrated levels, so set the patch level by ear before the show.");
    expect(texts({ levels: { input: 12, output: null } })).toContain("Level unknown: the capture gives no calibrated levels, so set the patch level by ear before the show.");
    expect(texts({ levels: { input: 12, output: 4.5 } })).toContain("Captured at 12 dBu in and 4.5 dBu out.");
  });

  it("gives the IR length each pedal keeps, and says the local preview can differ", () => {
    expect(texts({ format: "ir", model: null })[0]).toBe("Goes into a User IR slot. The GP-5 keeps the first 12 ms at 44.1 kHz, so a longer IR is cut there.");
    expect(texts({ format: "ir", model: null, device: "gp200" })[0]).toContain("keeps the first 23 ms");
    expect(texts({}).at(-1)).toBe("A preview in Tone Studio can differ from the pedal's own sound. Nothing changes the cab or gain on the pedal by itself.");
  });

  it("goes through every pedal without a stop for a supported capture", () => {
    for (const device of ["gp5", "gp50", "gp200", "gp200lt", "gp200jr", "gp150", "gp180"] as const) {
      expect(fit({ device }).some(({ tone }) => tone === "stop"), device).toBe(false);
    }
  });
});
