import { describe, expect, it } from "vitest";
import { versionLabel } from "./build-info";

describe("versionLabel", () => {
  it("adds the build commit after the version", () => {
    expect(versionLabel("0.9.68", "5d6647bd")).toBe("0.9.68 (5d6647bd)");
  });

  it("shows only the version when the commit is unknown", () => {
    expect(versionLabel("0.9.68", "")).toBe("0.9.68");
  });
});
