import { beforeEach, describe, expect, it } from "vitest";
import { usePedalDrumsCheck } from "./pedal-drums-check";

describe("usePedalDrumsCheck", () => {
  beforeEach(() => usePedalDrumsCheck.setState({ since: null }));
  it("keeps the first time the pedal became uncertain and clears on the performer's word", () => {
    usePedalDrumsCheck.getState().mark(100);
    usePedalDrumsCheck.getState().mark(200);
    expect(usePedalDrumsCheck.getState().since).toBe(100);
    usePedalDrumsCheck.getState().clear();
    expect(usePedalDrumsCheck.getState().since).toBeNull();
  });
});
