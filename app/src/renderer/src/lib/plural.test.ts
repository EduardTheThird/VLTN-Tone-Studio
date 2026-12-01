import { describe, expect, it } from "vitest";
import { plural, sentence } from "./plural";

describe("plural", () => {
  it("uses the singular for one and the plural otherwise", () => {
    expect(plural(0, "chord")).toBe("0 chords");
    expect(plural(1, "chord")).toBe("1 chord");
    expect(plural(2, "chord")).toBe("2 chords");
  });

  it("takes an irregular plural", () => {
    expect(plural(1, "match", "matches")).toBe("1 match");
    expect(plural(3, "match", "matches")).toBe("3 matches");
  });
});

describe("sentence", () => {
  it("adds a full stop only where one is missing", () => {
    expect(sentence("Tempo 120 BPM")).toBe("Tempo 120 BPM.");
    expect(sentence("Lyrics made.")).toBe("Lyrics made.");
    expect(sentence("Ready?")).toBe("Ready?");
    expect(sentence("  ")).toBe("");
  });
});
