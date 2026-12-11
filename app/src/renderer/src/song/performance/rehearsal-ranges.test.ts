import { describe, expect, it } from "vitest";
import { MAX_REHEARSAL_RANGES, rehearsalRanges } from "./rehearsal-ranges";

describe("rehearsalRanges", () => {
  it("keeps ranges inside the song that are long enough and named", () => {
    const raw = [
      { id: "a", name: "Chorus", start: 10, end: 20 },
      { id: "b", name: "Too short", start: 5, end: 5.2 },
      { id: "c", name: "Past the end", start: 50, end: 70 },
      { id: "d", name: "  ", start: 1, end: 4 },
      { id: "a", name: "Same id", start: 1, end: 4 },
      { id: "e", name: "Bridge", start: 0, end: 60 },
      null,
      "chorus",
    ];
    expect(rehearsalRanges(raw, 60).map(({ id }) => id)).toEqual(["a", "e"]);
  });

  it("reads nothing from a value that is not a list, and keeps at most the limit", () => {
    expect(rehearsalRanges({ id: "a" }, 60)).toEqual([]);
    const many = Array.from({ length: MAX_REHEARSAL_RANGES + 5 }, (_, i) => ({ id: `r${i}`, name: `R${i}`, start: 0, end: 1 }));
    expect(rehearsalRanges(many, 60)).toHaveLength(MAX_REHEARSAL_RANGES);
  });
});
