import { beforeEach, describe, expect, it } from "vitest";
import { durationWords, estimateSplitSeconds, recordSplitTime } from "./split-timing";

describe("split timing", () => {
  beforeEach(() => localStorage.clear());

  it("estimates from the last split with the same model and quality, scaled to the song", () => {
    expect(estimateSplitSeconds("hybrid", "max", 240)).toBeNull();
    recordSplitTime("hybrid", "max", 200, 1000);
    expect(estimateSplitSeconds("hybrid", "max", 240)).toBe(1200);
    expect(estimateSplitSeconds("hybrid", "fast", 240)).toBeNull();
    recordSplitTime("hybrid", "max", 100, 300);
    expect(estimateSplitSeconds("hybrid", "max", 240)).toBe(720);
  });

  it("ignores very short splits and survives a damaged entry", () => {
    recordSplitTime("hybrid", "max", 5, 100);
    expect(estimateSplitSeconds("hybrid", "max", 240)).toBeNull();
    localStorage.setItem("vltn.song.split-timing.v1", "not json");
    expect(estimateSplitSeconds("hybrid", "max", 240)).toBeNull();
  });

  it("words the time", () => {
    expect(durationWords(42)).toBe("about 40 seconds");
    expect(durationWords(61)).toBe("about 60 seconds");
    expect(durationWords(720)).toBe("about 12 minutes");
  });
});
