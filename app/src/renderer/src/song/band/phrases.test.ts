import { describe, expect, it } from "vitest";
import { sungPickup, turnOwner, turnParts } from "./phrases";

describe("one fill at a time (spec 255)", () => {
  const beats = Array.from({ length: 12 }, (_, i) => i * 0.5);

  it("gives the drums the first phrase of each pair and the bass the second when both play", () => {
    const both = { drums: true, bass: true };
    expect([0, 1, 2, 3].map((phrase) => turnOwner(phrase, both, false))).toEqual(["drums", "bass", "drums", "bass"]);
  });

  it("gives every phrase to the one part that plays, and none to a part that is off", () => {
    expect(turnOwner(1, { drums: true, bass: false }, false)).toBe("drums");
    expect(turnOwner(0, { drums: false, bass: true }, false)).toBe("bass");
    expect(turnOwner(0, { drums: false, bass: false }, false)).toBe("neither");
  });

  it("gives a phrase end under a sung pickup to neither part", () => {
    expect(turnOwner(0, { drums: true, bass: true }, true)).toBe("neither");
  });

  it("counts the bass as varying only when it plays a part with fills", () => {
    const plan = { play: { drums: true, bass: true }, bassPart: "groove", fills: 1 };
    expect(turnParts(plan)).toEqual({ drums: true, bass: true });
    expect(turnParts({ ...plan, fills: 0 }).bass).toBe(false);
    expect(turnParts({ ...plan, bassPart: "rest" }).bass).toBe(false);
    expect(turnParts({ ...plan, play: { drums: false, bass: true } })).toEqual({ drums: false, bass: true });
  });

  it("reads a sung line in a bar's last two beats as a pickup, and not one on its downbeat or the next", () => {
    // The bar is beats 0 to 3 (0 s to 2 s); its last two beats are 1 s to 2 s.
    expect(sungPickup([1], beats, 0, 4)).toBe(true);
    expect(sungPickup([1.9], beats, 0, 4)).toBe(true);
    expect(sungPickup([0], beats, 0, 4)).toBe(false);
    expect(sungPickup([0.9], beats, 0, 4)).toBe(false);
    expect(sungPickup([2], beats, 0, 4)).toBe(false);
    expect(sungPickup([], beats, 0, 4)).toBe(false);
  });

  it("reads the last bar of the grid up to one beat past its last beat", () => {
    expect(sungPickup([5.8], beats, 8, 12)).toBe(true);
    expect(sungPickup([6.1], beats, 8, 12)).toBe(false);
  });
});
