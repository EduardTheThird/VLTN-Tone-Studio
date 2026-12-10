import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Setlist MIDI deletes the capture editor (spec 202). The song code must not reach into it, or that app stops building.
const SONG_DIR = join(__dirname, "..", "..");

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.tsx?$/.test(name) ? [path] : [];
  });
}

describe("song code boundary", () => {
  it("imports nothing from the capture editor", () => {
    const offenders = sourceFiles(SONG_DIR).filter(
      (file) =>
        file !== __filename &&
        readFileSync(file, "utf8").includes("screens/capture"),
    );
    expect(offenders).toEqual([]);
  });
});
