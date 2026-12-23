import { describe, expect, it } from "vitest";
import { callKind, sectionCalls } from "./section-calls";
import type { Section } from "./sections";

const section = (id: string, name: string, start: number): Section => ({ id, name, start, end: start + 8, mode: "continue" });

describe("callKind", () => {
  it("reads the kind of call from the section's name", () => {
    expect(callKind("Verse 2")).toBe("guide-verse");
    expect(callKind("Verse2")).toBe("guide-verse");
    expect(callKind("CHORUS1")).toBe("guide-chorus");
    expect(callKind("Middle8")).toBe("guide-bridge");
    expect(callKind("Pre-chorus")).toBe("guide-pre");
    expect(callKind("Prechorus")).toBe("guide-pre");
    expect(callKind("Final chorus")).toBe("guide-chorus");
    expect(callKind("Middle 8")).toBe("guide-bridge");
    expect(callKind("Guitar solo")).toBe("guide-solo");
    expect(callKind("Intro")).toBe("guide-intro");
    expect(callKind("Coda")).toBe("guide-outro");
    expect(callKind("Breakdown")).toBeNull();
    expect(callKind("Post-chorus")).toBeNull();
    expect(callKind("Post Chorus 2")).toBeNull();
  });
});

describe("sectionCalls", () => {
  it("puts each call one bar before its section, on the click's beats, and skips the first section", () => {
    // 120 BPM from 0.5 s: a beat every half second, so a 4-beat lead is 2 seconds.
    const calls = sectionCalls([section("c", "Chorus", 16.5), section("i", "Intro", 0.5), section("v", "Verse", 4.5), section("x", "Breakdown", 24.5)], 4, undefined, 0.5, 0.5);
    expect(calls).toEqual([
      { time: 2.5, kind: "guide-verse", sectionId: "v" },
      { time: 14.5, kind: "guide-chorus", sectionId: "c" },
    ]);
  });

  it("snaps a section start to the nearest beat of the grid and counts the lead in grid beats", () => {
    const grid = { bpm: 100, beatsPerBar: 4, beats: [0, 0.6, 1.2, 1.9, 2.5, 3.1, 3.7, 4.4, 5.0] };
    const calls = sectionCalls([section("v", "Verse", 4.42)], 4, grid as never, 0, 0.6);
    expect(calls).toEqual([{ time: 1.9, kind: "guide-verse", sectionId: "v" }]);
  });

  it("gives no call to a section that starts away from every grid beat", () => {
    const grid = { bpm: 100, beatsPerBar: 4, beats: [0, 0.6, 1.2, 1.8, 2.4, 3.0] };
    expect(sectionCalls([section("v", "Verse", 9)], 2, grid as never, 0, 0.6)).toEqual([]);
  });
});
