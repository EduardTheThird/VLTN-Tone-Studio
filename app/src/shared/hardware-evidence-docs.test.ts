import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { hardwareResultsTable } from "./hardware-evidence";

// The guide's Hardware results table is written from the reviewed results, so the two cannot drift apart.
describe("Performance guide hardware results", () => {
  it("matches the reviewed results", () => {
    const guide = readFileSync(join(__dirname, "../../../docs/PERFORMANCE.md"), "utf8");
    expect(guide).toContain(hardwareResultsTable());
  });
});
