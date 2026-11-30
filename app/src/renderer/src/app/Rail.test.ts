import { describe, expect, it } from "vitest";
import { railItems } from "./Rail";

describe("railItems", () => {
  it("keeps the full rail with My rig mode off", () => {
    expect(railItems(false).map((item) => item.screen)).toEqual(["rig", "library", "setlist", "tones", "device", "song"]);
  });

  it("puts Songs & sets first and leaves out Preset setlists in My rig mode", () => {
    expect(railItems(true).map((item) => item.screen)).toEqual(["song", "rig", "library", "tones", "device"]);
  });
});
