import { describe, expect, it } from "vitest";
import { findOnsets, loopbackDelay, readCueDelay, saveCueDelay } from "./loopback-delay";

describe("loop-back delay", () => {
  it("finds each beep's arrival in the recording", () => {
    const rate = 1000;
    const samples = new Float32Array(3000);
    samples[512] = 0.5;
    samples[1515] = -0.6;
    samples[2600] = 0.02; // too quiet to count
    expect(findOnsets(samples, rate, [0.5, 1.5, 2.5])).toEqual([0.512, 1.515, null]);
  });

  it("takes the median round trip and removes the reported input delay", () => {
    const result = loopbackDelay([1, 2, 3, 4], [1.012, 2.0125, 3.013, 4.05], 0.004);
    expect(result).toEqual({ roundTripMs: 12.8, outputMs: 9, found: 4, spreadMs: 38 });
  });

  it("halves the round trip without an input delay, and needs three beeps", () => {
    expect(loopbackDelay([1, 2, 3], [1.02, 2.02, 3.02])?.outputMs).toBe(10);
    expect(loopbackDelay([1, 2, 3], [1.02, null, 3.02])).toBeNull();
    expect(loopbackDelay([1, 2, 3], [0.9, 1.9, 2.9])).toBeNull();
  });

  it("keeps the cue delay within its limit", () => {
    saveCueDelay(localStorage, 12.4);
    expect(readCueDelay(localStorage)).toBe(12);
    saveCueDelay(localStorage, 900);
    expect(readCueDelay(localStorage)).toBe(250);
    localStorage.setItem("vltn.performance.cue-delay.v1", "nonsense");
    expect(readCueDelay(localStorage)).toBe(0);
  });
});
