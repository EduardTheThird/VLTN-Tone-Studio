// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { dropExportFolder, finishExportFolder, startExportFolder } from "./export-folder";

let dir: string;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "export-folder-"));
});
afterEach(() => rm(dir, { recursive: true, force: true }));

describe("export folders", () => {
  it("writes into an incomplete folder and gives it its own name only when finished", async () => {
    const working = await startExportFolder(dir, "Friday set emergency tracks 2026-12-16 2105");
    expect(working).toBe(join(dir, "Friday set emergency tracks 2026-12-16 2105 (incomplete)"));
    await writeFile(join(working, "01 Insomnia.wav"), "x");
    const done = await finishExportFolder(working, dir, "Friday set emergency tracks 2026-12-16 2105");
    expect(done).toBe(join(dir, "Friday set emergency tracks 2026-12-16 2105"));
    expect(await readdir(done)).toEqual(["01 Insomnia.wav"]);
    expect(await readdir(dir)).toEqual(["Friday set emergency tracks 2026-12-16 2105"]);
  });

  it("never replaces a finished folder of the same name", async () => {
    await mkdir(join(dir, "Set"));
    await writeFile(join(dir, "Set", "01 Old.wav"), "good");
    const working = await startExportFolder(dir, "Set");
    const done = await finishExportFolder(working, dir, "Set");
    expect(done).toBe(join(dir, "Set 2"));
    expect(await readdir(join(dir, "Set"))).toEqual(["01 Old.wav"]);
  });

  it("numbers a second incomplete folder rather than writing into the first", async () => {
    const first = await startExportFolder(dir, "Set");
    const second = await startExportFolder(dir, "Set");
    expect(first).not.toBe(second);
    expect(second).toBe(join(dir, "Set 2 (incomplete)"));
  });

  it("removes an unfinished folder, and nothing that is not one", async () => {
    const working = await startExportFolder(dir, "Set");
    await writeFile(join(working, "01 Half.wav"), "x");
    await dropExportFolder(working);
    await mkdir(join(dir, "Keep"));
    await dropExportFolder(join(dir, "Keep"));
    expect(await readdir(dir)).toEqual(["Keep"]);
  });
});
