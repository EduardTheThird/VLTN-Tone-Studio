import { describe, expect, it } from "vitest";
import { lineCheckSteps, lineCheckSummary, readLineCheck, saveLineCheck, LINE_CHECK_KEY } from "./line-check";
import { PEDAL_PROFILES } from "./pedal-profiles";

const profile = (id: string) => PEDAL_PROFILES.find((p) => p.id === id)!;
const rhythm = { channel: 2, start: 80, division: 81, fill: 82, stop: 83 };

describe("lineCheckSteps", () => {
  it("checks Main left, Main right and the click first, then each pedal it can undo", () => {
    const steps = lineCheckSteps({
      privateClick: true,
      cards: [
        { profile: profile("valeton-gp180"), channel: 16 },
        { profile: profile("strymon-timeline"), channel: 1 },
        { profile: profile("boss-rc10r"), channel: 2 },
      ],
      assignments: {},
      rhythm,
    });
    expect(steps.map((step) => step.id)).toEqual(["main-left", "main-right", "click", "strymon-timeline", "boss-rc10r"]);
    expect(steps[2].expect).toContain("none from the PA");
    const rc = steps[4];
    expect(rc.kind === "midi" && rc.first).toEqual([
      [0xb1, 80, 127],
      [0xb1, 80, 0],
    ]);
    expect(rc.kind === "midi" && rc.then).toEqual([
      [0xb1, 83, 127],
      [0xb1, 83, 0],
    ]);
    const timeline = steps[3];
    expect(timeline.kind === "midi" && timeline.first[0][0]).toBe(0xb0);
  });

  it("says the click reaches the PA when it shares Main", () => {
    const steps = lineCheckSteps({ privateClick: false, cards: [], assignments: {} });
    expect(steps[2].expect).toContain("PA plays them too");
  });
});

describe("line check record", () => {
  const steps = lineCheckSteps({ privateClick: true, cards: [], assignments: {} });

  it("summarises what was not heard and what was not marked", () => {
    expect(lineCheckSummary(null, steps)).toContain("No line check yet");
    const at = "2026-11-30T08:00:00.000Z";
    expect(lineCheckSummary({ at, results: { "main-left": "heard", "main-right": "missing" } }, steps)).toContain("not heard: Main right");
    expect(lineCheckSummary({ at, results: { "main-left": "heard" } }, steps)).toContain("2 steps not marked");
    expect(lineCheckSummary({ at, results: { "main-left": "heard", "main-right": "heard", click: "heard" } }, steps)).toContain("everything heard");
  });

  it("round-trips through storage and drops anything malformed", () => {
    saveLineCheck(localStorage, { at: "2026-11-30T08:00:00.000Z", results: { click: "heard" } });
    expect(readLineCheck(localStorage)).toEqual({ at: "2026-11-30T08:00:00.000Z", results: { click: "heard" } });
    localStorage.setItem(LINE_CHECK_KEY, JSON.stringify({ at: 5, results: {} }));
    expect(readLineCheck(localStorage)).toBeNull();
    localStorage.setItem(LINE_CHECK_KEY, "{");
    expect(readLineCheck(localStorage)).toBeNull();
  });
});
