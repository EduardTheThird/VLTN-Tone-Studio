import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { systemCases, systemResults } from "./rc10r-core/fixtures/cases.mjs";
import { readSystemPair } from "./rc10r-core/system.mjs";
import { readRc10rSystemPair } from "./rc10r-system";

// Spec 194: the RC-10R core is vendored from RC-10R Workbench. These run the same cases as Workbench's own suite and refuse local edits.
const CORE = join(__dirname, "rc10r-core");
const fixture = (name: string) => new Uint8Array(readFileSync(join(CORE, "fixtures", name)));
const cases = systemCases(fixture("pedal-SYSTEM1.RC0"), fixture("pedal-SYSTEM2.RC0"));

function filesUnder(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? filesUnder(path) : [relative(CORE, path)];
  });
}

describe("vendored rc10r-core", () => {
  it("matches the Workbench commit it was copied from", () => {
    const vendored = JSON.parse(readFileSync(join(CORE, "VENDORED_FROM.json"), "utf8")) as { commit: string; files: Record<string, string> };
    expect(vendored.commit).toMatch(/^[0-9a-f]{40}$/);
    const copied = filesUnder(CORE).filter((file) => file !== "VENDORED_FROM.json" && file !== "README.md").sort();
    expect(copied).toEqual(Object.keys(vendored.files).sort());
    for (const file of copied) expect([file, createHash("sha256").update(readFileSync(join(CORE, file))).digest("hex")]).toEqual([file, vendored.files[file]]);
  });

  it("reads the shared settings cases as Workbench does", () => {
    const expected = JSON.parse(readFileSync(join(CORE, "fixtures", "expected.json"), "utf8"));
    expect(systemResults(readSystemPair, cases)).toEqual(expected);
  });

  it("names the fields the app compares for a real pedal's settings", () => {
    const settings = readRc10rSystemPair(cases[0].first, cases[0].second);
    expect(settings).toMatchObject({ controlChannel: 2, programChangeOut: true, clockOut: true, missing: [] });
    expect(settings.cc).toMatchObject({ rhythmStart: 80, rhythmDivision: 81, rhythmFill: 82, rhythmStop: 83, rhythmBreak: null, loopStart: 70 });
    const older = cases.find((entry) => entry.name === "firmware without RHY LEVEL CC")!;
    expect(readRc10rSystemPair(older.first, older.second).missing).toEqual(["rhythmLevel"]);
  });
});
