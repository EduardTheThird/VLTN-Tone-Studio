import { expect, it } from "vitest";
import { DEFAULT_BAND_SETTINGS, parseBandSettings, planSections } from "./arrangement";
import { heardOffset, loopOffset, withAuditionStyles } from "./style-audition";

it("keeps an audition swap at the same point in the loop across wraps", () => {
  expect(loopOffset(2, 2, 8)).toBe(0);
  expect(loopOffset(2, 5, 8)).toBe(3);
  expect(loopOffset(2, 21, 8)).toBe(3);
});

it("places a tap where the performer heard it, behind the context clock by the output latency", () => {
  expect(heardOffset(2, 5, 0, 8)).toBe(3);
  expect(heardOffset(2, 5, 0.2, 8)).toBeCloseTo(2.8);
  expect(heardOffset(2, 2.1, 0.2, 8)).toBeNull();
  expect(heardOffset(2, 5, Number.NaN, 8)).toBe(3);
});

it("separates drum and bass styles while preserving the original settings", () => {
  const current = { ...DEFAULT_BAND_SETTINGS, sections: { verse: { bassPart: "pulse" as const }, break: { bassPart: "rest" as const } } };
  const next = withAuditionStyles(current, { drums: "dance", bass: "hip-hop" });
  expect(next).toMatchObject({ style: "dance", drumPattern: "style", bassStyle: "hip-hop", bassFrom: "style" });
  expect(current.bassStyle).toBeUndefined();
  const saved = parseBandSettings(JSON.parse(JSON.stringify(next)));
  const plans = planSections([
    { id: "verse", name: "Verse", start: 0, end: 16, mode: "continue" },
    { id: "break", name: "Break", start: 16, end: 32, mode: "continue" },
  ], 32, saved);
  expect(plans[0]).toMatchObject({ style: "dance", bassStyle: "hip-hop", bassPart: "groove" });
  expect(plans[1].bassPart).toBe("rest");
  const drumsOnly = withAuditionStyles(current, { drums: "metal" });
  expect(drumsOnly.bassFrom).toBe(current.bassFrom);
  expect(drumsOnly.bassStyle).toBe(current.style);
});

it("changes only the target section and leaves a locked section untouched", () => {
  const settings = { ...DEFAULT_BAND_SETTINGS, drumPattern: "build" as const, bassFrom: "auto" as const, sections: {
    verse: { style: "rock" as const, bassPart: "ring" as const },
    chorus: { style: "pop" as const, bassPart: "pulse" as const },
  } };
  const sections = [
    { id: "verse", name: "Verse", start: 0, end: 8, mode: "continue" as const },
    { id: "chorus", name: "Chorus", start: 8, end: 16, mode: "continue" as const },
  ];
  const drumsOnly = withAuditionStyles(settings, { drums: "hip-hop" }, "chorus");
  const plans = planSections(sections, 16, parseBandSettings(drumsOnly));
  expect(plans[0]).toEqual(planSections(sections, 16, settings)[0]);
  expect(plans[1]).toMatchObject({ style: "hip-hop", drumPattern: "style", drumSwing: 0.18, bassStyle: "pop", bassPart: "pulse" });
  expect(plans[1].styleBass).toBeUndefined();
  expect(drumsOnly).toMatchObject({ style: "rock", drumPattern: "build", bassFrom: "auto" });

  const both = withAuditionStyles(drumsOnly, { bass: "electro" }, "chorus");
  expect(planSections(sections, 16, parseBandSettings(both))[1]).toMatchObject({ style: "hip-hop", bassStyle: "electro", bassPart: "groove", styleBass: true });
  const locked = { ...both, sections: { ...both.sections, chorus: { ...both.sections.chorus, locked: true as const } } };
  expect(withAuditionStyles(locked, { drums: "metal" }, "chorus")).toBe(locked);
});
