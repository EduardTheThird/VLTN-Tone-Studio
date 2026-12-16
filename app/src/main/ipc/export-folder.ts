import { mkdir, rename, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import { sanitizeFileName } from "@shared/files-naming";

// A folder an export writes into one file at a time (spec 231). It is made as "<name> (incomplete)" and renamed to its own name only
// when every file is in, so a failed or cancelled export never replaces a finished folder or passes for one. Names already taken get a
// number: "<name> 2", "<name> 3".

const INCOMPLETE = " (incomplete)";
const TRIES = 100;

const exists = (path: string) =>
  stat(path).then(
    () => true,
    () => false,
  );

/** Makes the working folder inside `parent` and returns its path. */
export async function startExportFolder(parent: string, name: string): Promise<string> {
  const base = sanitizeFileName(name, "Export");
  for (let n = 1; n <= TRIES; n++) {
    const path = join(parent, `${base}${n === 1 ? "" : ` ${n}`}${INCOMPLETE}`);
    try {
      await mkdir(path);
      return path;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
    }
  }
  throw new Error("Too many folders of that name already exist.");
}

/** Gives the finished working folder its own name, numbered when that name is taken, and returns the new path. */
export async function finishExportFolder(working: string, parent: string, name: string): Promise<string> {
  const base = sanitizeFileName(name, "Export");
  for (let n = 1; n <= TRIES; n++) {
    const path = join(parent, `${base}${n === 1 ? "" : ` ${n}`}`);
    if (await exists(path)) continue;
    await rename(working, path);
    return path;
  }
  throw new Error("Too many folders of that name already exist.");
}

/** Removes a working folder that was not finished. Only a path this module made is passed in. */
export async function dropExportFolder(working: string): Promise<void> {
  if (!working.endsWith(INCOMPLETE)) return;
  await rm(working, { recursive: true, force: true });
}
