import { describe, expect, it } from "vitest";
import { DEFAULT_OUTPUTS, type OutputConfig } from "@/song/audio/outputs";
import {
  CLICK_ISOLATION_STEP, lineCheckOtherRoute, lineCheckRoute, lineCheckShowIssues, lineCheckState, lineCheckSteps, lineCheckSummary, readLineCheck, saveLineCheck,
  LINE_CHECK_KEY,
} from "./line-check";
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
    expect(steps.map((step) => step.id)).toEqual(["main-left", "main-right", "click", "click-mains", "strymon-timeline", "boss-rc10r"]);
    expect(steps[2].expect).toContain("none from the PA");
    expect(steps[3]).toMatchObject({ kind: "audio", bus: "click", passWhen: "silent" });
    const rc = steps[5];
    expect(rc.kind === "midi" && rc.first).toEqual([
      [0xb1, 80, 127],
      [0xb1, 80, 0],
    ]);
    expect(rc.kind === "midi" && rc.then).toEqual([
      [0xb1, 83, 127],
      [0xb1, 83, 0],
    ]);
    const timeline = steps[4];
    expect(timeline.kind === "midi" && timeline.first[0][0]).toBe(0xb0);
  });

  it("says the click reaches the PA when it shares Main", () => {
    const steps = lineCheckSteps({ privateClick: false, cards: [], assignments: {} });
    expect(steps[2].expect).toContain("PA plays them too");
    expect(steps.some((step) => step.id === CLICK_ISOLATION_STEP)).toBe(false);
  });
});

describe("line check record", () => {
  const steps = lineCheckSteps({ privateClick: true, cards: [], assignments: {} });

  it("summarises what was not heard and what was not marked", () => {
    expect(lineCheckSummary(null, steps)).toContain("No line check yet");
    const at = "2026-11-30T08:00:00.000Z";
    expect(lineCheckSummary({ at, results: { "main-left": "heard", "main-right": "missing" } }, steps)).toContain("not heard: Main right");
    expect(lineCheckSummary({ at, results: { "main-left": "heard" } }, steps)).toContain("3 steps not marked");
    // Hearing the click in the ears is not enough: the PA step is still unchecked.
    expect(lineCheckSummary({ at, results: { "main-left": "heard", "main-right": "heard", click: "heard" } }, steps)).toContain("1 step not marked");
    const all = { "main-left": "heard", "main-right": "heard", click: "heard", [CLICK_ISOLATION_STEP]: "missing" } as const;
    expect(lineCheckSummary({ at, results: all }, steps)).toContain("everything checked");
    expect(lineCheckSummary({ at, results: { ...all, [CLICK_ISOLATION_STEP]: "heard" } }, steps)).toContain("the click reached the PA");
  });

  it("passes the click on the PA only when it was marked silent", () => {
    const at = "2026-12-13T08:00:00.000Z";
    expect(lineCheckState(null)).toEqual({ faults: false, clickOnPa: false, clickIsolated: false });
    expect(lineCheckState({ at, results: { click: "heard" } })).toEqual({ faults: false, clickOnPa: false, clickIsolated: false });
    expect(lineCheckState({ at, results: { click: "heard", [CLICK_ISOLATION_STEP]: "missing" } })).toEqual({ faults: false, clickOnPa: false, clickIsolated: true });
    expect(lineCheckState({ at, results: { click: "heard", [CLICK_ISOLATION_STEP]: "heard" } })).toEqual({ faults: true, clickOnPa: true, clickIsolated: false });
    expect(lineCheckState({ at, results: { "main-right": "missing" } }).faults).toBe(true);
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

describe("lineCheckShowIssues", () => {
  const at = "2026-12-13T08:00:00.000Z";
  const now = Date.parse(at) + 60_000;
  const heard = { "main-left": "heard", "main-right": "heard", click: "heard" } as const;

  it("asks for a line check when there is none or it is stale", () => {
    expect(lineCheckShowIssues(null, now, true).warnings[0]).toContain("No line check");
    expect(lineCheckShowIssues({ at, results: heard }, now + 13 * 3600_000, true).warnings[0]).toContain("No line check");
  });

  it("warns until a private click is marked silent on the PA, and stops the show when the PA played it", () => {
    expect(lineCheckShowIssues({ at, results: heard }, now, true).warnings[0]).toContain("absent from both Main outputs");
    expect(lineCheckShowIssues({ at, results: heard }, now, false)).toEqual({ errors: [], warnings: [] });
    expect(lineCheckShowIssues({ at, results: { ...heard, [CLICK_ISOLATION_STEP]: "missing" } }, now, true)).toEqual({ errors: [], warnings: [] });
    const leaked = lineCheckShowIssues({ at, results: { ...heard, [CLICK_ISOLATION_STEP]: "heard" } }, now, true);
    expect(leaked.errors[0]).toContain("heard the click on the PA");
    expect(leaked.warnings).toEqual([]);
  });

  it("names steps that were not heard", () => {
    expect(lineCheckShowIssues({ at, results: { ...heard, "main-right": "missing" } }, now, false).warnings[0]).toContain("did not hear");
  });
});

describe("line check route (spec 209)", () => {
  const at = "2026-12-16T08:00:00.000Z";
  const now = Date.parse(at) + 60_000;
  const passed = { "main-left": "heard", "main-right": "heard", click: "heard", [CLICK_ISOLATION_STEP]: "missing" } as const;
  const onyx: OutputConfig = { ...DEFAULT_OUTPUTS, deviceId: "id-1", label: "Onyx8", buses: { ...DEFAULT_OUTPUTS.buses, click: { channels: [2, 3], gain: 1 } } };

  it("names the Main device and pair and where the click goes, by label rather than device ID", () => {
    expect(lineCheckRoute(onyx).text).toBe("Main: Onyx8 1/2, click: Onyx8 3/4");
    expect(lineCheckRoute({ ...onyx, deviceId: "id-2" }).key).toBe(lineCheckRoute(onyx).key);
    expect(lineCheckRoute(DEFAULT_OUTPUTS).text).toBe("Main: System default 1/2, click: shared with Main");
    const phones = { ...DEFAULT_OUTPUTS, clickDevice: { deviceId: "p", label: "Headphones" } };
    expect(lineCheckRoute(phones).text).toBe("Main: System default 1/2, click: Headphones 1/2");
    expect(lineCheckRoute(phones).key).not.toBe(lineCheckRoute(DEFAULT_OUTPUTS).key);
    expect(lineCheckRoute({ ...onyx, buses: { ...onyx.buses, click: { channels: [4, 5], gain: 1 } } }).key).not.toBe(lineCheckRoute(onyx).key);
    // A gain change is not a new route.
    expect(lineCheckRoute({ ...onyx, buses: { ...onyx.buses, main: { channels: [0, 1], gain: 0.5 } } }).key).toBe(lineCheckRoute(onyx).key);
  });

  it("a check on other outputs proves nothing for these, including a private click it marked silent", () => {
    const route = lineCheckRoute(onyx);
    const record = { at, results: passed, route };
    expect(lineCheckShowIssues(record, now, true, route)).toEqual({ errors: [], warnings: [] });
    const moved = lineCheckRoute({ ...onyx, buses: { ...onyx.buses, click: { channels: [4, 5], gain: 1 } } });
    expect(lineCheckOtherRoute(record, moved)).toBe(true);
    expect(lineCheckShowIssues(record, now, true, moved).warnings).toEqual([
      "The last line check was for other outputs (Main: Onyx8 1/2, click: Onyx8 3/4). The outputs are now Main: Onyx8 1/2, click: Onyx8 5/6, so run it again in My rig.",
    ]);
    // A click heard on the PA on another route is not an error on this one, but the check still has to be run again.
    const leaked = { at, results: { ...passed, [CLICK_ISOLATION_STEP]: "heard" as const }, route };
    expect(lineCheckShowIssues(leaked, now, true, moved).errors).toEqual([]);
    expect(lineCheckShowIssues(leaked, now, true, route).errors[0]).toContain("heard the click on the PA");
  });

  it("an older check with no outputs recorded no longer confirms a private click, and storage keeps the route", () => {
    const route = lineCheckRoute(onyx);
    expect(lineCheckOtherRoute({ at, results: passed }, route)).toBe(false);
    expect(lineCheckShowIssues({ at, results: passed }, now, true, route).warnings[0]).toContain("doesn't say which outputs it tested");
    expect(lineCheckShowIssues({ at, results: passed }, now, false, route)).toEqual({ errors: [], warnings: [] });
    saveLineCheck(localStorage, { at, results: passed, route });
    expect(readLineCheck(localStorage)).toEqual({ at, results: passed, route });
    localStorage.setItem(LINE_CHECK_KEY, JSON.stringify({ at, results: passed, route: { key: 5 } }));
    expect(readLineCheck(localStorage)).toEqual({ at, results: passed });
  });
});
