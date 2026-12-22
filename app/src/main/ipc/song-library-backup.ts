import { PEDAL_SETTINGS_FILE, PEDAL_SETTINGS_MAX_BYTES, parsePedalSettings, type PedalSettingsFile } from "@shared/pedal-settings";
import { createReadStream, createWriteStream } from "node:fs";
import { copyFile, link, lstat, mkdir, mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { basename, dirname, isAbsolute, join, relative, resolve } from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { Transform } from "node:stream";
import { c as createTar, Parser, type ReadEntry } from "tar";
import {
  LIBRARY_VERSION,
  TRACK_NAMES,
  chartFiles,
  isChartFileName,
  isTrackFileName,
  trackFiles,
  upgradeIndex,
  validId,
  validateOrganisation,
  validatePlaylists,
  validateSong,
  type LibraryBackupPreview,
  type LibraryTransferProgress,
  type SetBackupOptions,
  type StoredLibrary,
} from "@shared/song-library";
import { renameRetry } from "./fs-atomic";
import type { DiskIndex } from "./song-library-store";

const MANIFEST = "backup-manifest.json",
  INDEX = "library.json";
const MAX_METADATA = 8 * 1024 * 1024,
  MAX_FILES = 50000,
  MAX_BYTES = 512 * 1024 ** 3;
interface BackupFile {
  path: string;
  bytes: number;
  sha256: string;
}
interface PortableSet {
  name: string;
  smartSnapshot: boolean;
  dependencies: (SetBackupOptions["dependencies"][string] & { title: string })[];
}
interface Manifest {
  format: "vltn-song-library";
  /** 1–4 are the historical library formats. Version 5 includes the pedal settings file with a v4 library index. */
  version: 1 | 2 | 3 | 4 | 5;
  files: BackupFile[];
  portableSet?: PortableSet & { instructions: string[] };
}
type Progress = (value: LibraryTransferProgress) => void;
const invalid = () => new Error("Invalid or damaged song-library backup.");
const SAFE_RAW = new RegExp(`^[a-f0-9-]{36}/(${TRACK_NAMES.join("|")})-[01]\\.f32$`);
/** A revision folder's file: the UUID, one slash, then one name with no slash in it. The name is checked against the allow-lists below. */
const SAFE_FLAC = /^[a-f0-9-]{36}\/([^/]+)$/;
/**
 * Raw v1 channels, a FLAC track file (a legacy track or an imported one), or a song's PDF chart and its annotations. Anything else, including
 * a name with a slash, a dot-dot or a different extension, is refused before any file is written.
 */
const safePath = (path: string) => {
  if (path === INDEX || path === PEDAL_SETTINGS_FILE || SAFE_RAW.test(path)) return true;
  const name = SAFE_FLAC.exec(path)?.[1];
  return name !== undefined && (isTrackFileName(name) || isChartFileName(name));
};
export function validateDiskIndex(value: unknown): DiskIndex {
  const index = value as DiskIndex;
  if (
    !index ||
    ![1, 2, 3, 4].includes(index.version) ||
    !Array.isArray(index.songs) ||
    !Array.isArray(index.playlists) ||
    !index.revisions ||
    typeof index.revisions !== "object" ||
    Array.isArray(index.revisions)
  )
    throw invalid();
  if (new Set(index.songs.map((s) => s.id)).size !== index.songs.length || Object.keys(index.revisions).length !== index.songs.length) throw invalid();
  const revisions = new Set<string>();
  for (const song of index.songs) {
    validateSong(song);
    const rev = index.revisions[song.id];
    if (!validId(rev) || revisions.has(rev)) throw invalid();
    revisions.add(rev);
    for (const track of song.audio) if (!Number.isSafeInteger(track.frames * 4)) throw invalid();
  }
  validatePlaylists(index.playlists, index.songs);
  // An older backup is read in the v4 model, so its folders and history are empty and the restore needs no special case.
  const upgraded = upgradeIndex(index as StoredLibrary & { revisions: DiskIndex["revisions"] });
  validateOrganisation(upgraded);
  return upgraded;
}
/** Every file a backup holds for the songs: their audio, and their PDF chart with its annotations. */
function audioFiles(index: DiskIndex): Map<string, number> {
  const result = new Map<string, number>();
  for (const song of index.songs) {
    for (const track of song.audio) for (const { file, bytes } of trackFiles(track)) result.set(`${index.revisions[song.id]}/${file}`, bytes);
    for (const { file, bytes } of chartFiles(song.chart)) result.set(`${index.revisions[song.id]}/${file}`, bytes);
  }
  return result;
}
/** The digests a v2 index promises for its FLAC files; the manifest must agree with them. */
function audioHashes(index: DiskIndex): Map<string, string> {
  const result = new Map<string, string>();
  for (const song of index.songs) {
    for (const track of song.audio) for (const { file, sha256 } of trackFiles(track)) if (sha256) result.set(`${index.revisions[song.id]}/${file}`, sha256);
    for (const { file, sha256 } of chartFiles(song.chart)) result.set(`${index.revisions[song.id]}/${file}`, sha256);
  }
  return result;
}
export async function fileHash(path: string): Promise<string> {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest("hex");
}
/** A missing pedal file is valid for libraries from earlier versions. */
export async function readPedalSettingsFile(root: string): Promise<{ data: PedalSettingsFile; bytes: number } | null> {
  const path = join(root, PEDAL_SETTINGS_FILE);
  try {
    const info = await lstat(path);
    if (!info.isFile() || info.size > PEDAL_SETTINGS_MAX_BYTES) throw new Error("Invalid pedal settings file.");
    return { data: parsePedalSettings(await readFile(path, "utf8")), bytes: info.size };
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw e;
  }
}

/** Errors from a drive or folder that cannot hold hard links (exFAT/FAT, some network shares, a link-count limit). */
const NO_HARD_LINKS = new Set(["EPERM", "EXDEV", "ENOTSUP", "EMLINK", "EISDIR", "ENOSYS"]);

/** Hard-link a file into the export stage, or copy it where the disk does not allow hard links. */
export async function linkOrCopy(from: string, to: string): Promise<void> {
  try {
    await link(from, to);
  } catch (e) {
    if (!NO_HARD_LINKS.has((e as NodeJS.ErrnoException).code ?? "")) throw e;
    await copyFile(from, to);
  }
}

/** The caller holds the store's serialization lock for a consistent snapshot. */
export async function exportBackup(root: string, index: DiskIndex, target: string, progress: Progress = () => {}, portableSet?: PortableSet): Promise<void> {
  validateDiskIndex(index);
  await mkdir(root, { recursive: true });
  const rootPath = await realpath(root),
    parent = await realpath(dirname(resolve(target)));
  const inside = relative(rootPath, parent);
  if (!inside || (!inside.startsWith(".." + (process.platform === "win32" ? "\\" : "/")) && inside !== ".." && !isAbsolute(inside)))
    throw new Error("Choose a backup location outside the managed song-library folder.");
  const files = audioFiles(index);
  const metadata = portableSet ? Buffer.from(JSON.stringify(index)) : await readFile(join(root, INDEX));
  if (metadata.length > MAX_METADATA) throw new Error("Library metadata exceeds the supported backup size.");
  files.set(INDEX, metadata.length);
  const pedals = await readPedalSettingsFile(root);
  if (pedals) files.set(PEDAL_SETTINGS_FILE, pedals.bytes);
  if (files.size > MAX_FILES) throw new Error("This library exceeds the backup file limit.");
  const manifest: Manifest = { format: "vltn-song-library", version: pedals ? 5 : LIBRARY_VERSION, files: [] };
  if (portableSet) {
    manifest.portableSet = {
      ...portableSet,
      instructions: [
        "Restore this archive with Restore song library. Saved audio includes rendered band parts.",
        "To regenerate with the original tone, download the listed TONE3000 files or relink the listed local captures and IRs on this machine.",
        "Recreate any listed MIDI macros in the MIDI commands editor, select your MIDI and audio outputs, and verify your rig before arming cues.",
        pedals ? "pedals.json holds the saved pedal profiles and channel settings." : "No pedal settings were saved for this library.",
      ],
    };
  }
  const hashes = audioHashes(index);
  // Check every file before refusing, so all missing or damaged files can be fixed in one pass.
  const titles = new Map(index.songs.map((song) => [index.revisions[song.id], song.title]));
  const label = (path: string) => {
    const [revision, ...file] = path.split("/");
    const title = titles.get(revision);
    return title && file.length ? `${title}: ${file.join("/")}` : path;
  };
  const damaged: string[] = [];
  let total = 0,
    done = 0;
  for (const [path, bytes] of files) {
    progress({ phase: "Checking saved files", completed: done++, total: files.size });
    if (path !== INDEX) {
      const info = await lstat(join(root, path)).catch(() => null);
      if (!info?.isFile() || info.size !== bytes) {
        damaged.push(`${label(path)} (missing or wrong size)`);
        continue;
      }
    }
    total += bytes;
    if (total > MAX_BYTES) throw new Error("Library backup exceeds 512 GiB uncompressed.");
    const sha256 = path === INDEX ? createHash("sha256").update(metadata).digest("hex") : await fileHash(join(root, path));
    if (hashes.has(path) && hashes.get(path) !== sha256) {
      damaged.push(`${label(path)} (checksum mismatch)`);
      continue;
    }
    manifest.files.push({ path, bytes, sha256 });
  }
  if (damaged.length)
    throw new Error(`Missing or damaged saved ${damaged.length === 1 ? "file" : `files (${damaged.length})`}, so no backup was written: ${damaged.join("; ")}.`);
  const manifestBytes = Buffer.from(JSON.stringify(manifest));
  if (manifestBytes.length > MAX_METADATA) throw new Error("Backup manifest exceeds the supported size.");
  const temp = join(parent, `.${basename(target)}.${randomUUID()}.partial`);
  const stage = portableSet ? await mkdtemp(join(root, ".export-")) : root;
  try {
    if (portableSet) {
      await writeFile(join(stage, INDEX), metadata);
      for (const path of files.keys()) {
        if (path === INDEX) continue;
        const destination = join(stage, path);
        await mkdir(dirname(destination), { recursive: true });
        await linkOrCopy(join(root, path), destination);
      }
    }
    await writeFile(join(stage, MANIFEST), manifestBytes);
    done = 0;
    await createTar(
      {
        cwd: stage,
        file: temp,
        gzip: true,
        portable: true,
        strict: true,
        follow: false,
        filter: () => {
          progress({ phase: "Compressing library", completed: done++, total: files.size + 1 });
          return true;
        },
      },
      [MANIFEST, INDEX, ...(pedals ? [PEDAL_SETTINGS_FILE] : []), ...[...files.keys()].filter((p) => p !== INDEX && p !== PEDAL_SETTINGS_FILE)],
    );
    await renameRetry(temp, resolve(target));
    progress({ phase: "Backup complete", completed: files.size + 1, total: files.size + 1 });
  } finally {
    await rm(temp, { force: true }).catch(() => {});
    if (portableSet) await rm(stage, { recursive: true, force: true }).catch(() => {});
    else await rm(join(root, MANIFEST), { force: true }).catch(() => {});
  }
}
/** Read only regular, declared files. No archive path is passed to an extraction API. */
export async function readBackup(file: string, stage: string, progress: Progress = () => {}): Promise<DiskIndex> {
  await mkdir(stage, { recursive: true });
  let manifest: Manifest | undefined,
    index: DiskIndex | undefined,
    totalBytes = 0,
    completed = 0;
  const seen = new Set<string>(),
    declared = new Map<string, BackupFile>(),
    pending: Promise<void>[] = [];
  const controller = new AbortController();
  let failed = false;
  const input = createReadStream(file);
  const parser = new Parser({ strict: true, maxMetaEntrySize: MAX_METADATA, maxDecompressionRatio: 2048 });
  let rejectArchive: (error: Error) => void = () => {};
  const fail = (error: unknown) => {
    if (failed) return;
    failed = true;
    const e = error instanceof Error ? error : invalid();
    controller.abort();
    input.destroy();
    parser.abort(e);
    rejectArchive(e);
  };
  const complete = new Promise<void>((resolve, reject) => {
    rejectArchive = reject;
    parser.on("error", fail);
    input.on("error", fail);
    parser.on("end", resolve);
    parser.on("entry", (entry: ReadEntry) => {
      try {
        entry.on("error", fail);
        const path = entry.path;
        if (entry.type !== "File" || seen.has(path) || seen.size >= MAX_FILES + 1 || !Number.isSafeInteger(entry.size) || entry.size < 0) throw invalid();
        seen.add(path);
        totalBytes += entry.size;
        if (totalBytes > MAX_BYTES + MAX_METADATA) throw invalid();
        if (path === MANIFEST) {
          if (seen.size !== 1 || entry.size > MAX_METADATA) throw invalid();
          const chunks: Buffer[] = [];
          entry.on("data", (chunk) => chunks.push(Buffer.from(chunk)));
          entry.on("end", () => {
            try {
              manifest = JSON.parse(Buffer.concat(chunks).toString("utf8")) as Manifest;
              if (
                !manifest ||
                manifest.format !== "vltn-song-library" ||
                ![1, 2, 3, 4, 5].includes(manifest.version) ||
                !Array.isArray(manifest.files) ||
                !manifest.files.length ||
                manifest.files.length > MAX_FILES
              )
                throw invalid();
              const paths = new Set<string>();
              let bytes = 0;
              for (const f of manifest.files) {
                if (
                  !f ||
                  typeof f.path !== "string" ||
                  !safePath(f.path) ||
                  paths.has(f.path) ||
                  !Number.isSafeInteger(f.bytes) ||
                  f.bytes < 1 ||
                  !/^[a-f0-9]{64}$/.test(f.sha256)
                )
                  throw invalid();
                paths.add(f.path);
                declared.set(f.path, f);
                bytes += f.bytes;
              }
              const pedals = declared.get(PEDAL_SETTINGS_FILE);
              if (!paths.has(INDEX) || bytes > MAX_BYTES || (manifest.version === 5) !== !!pedals || (pedals && pedals.bytes > PEDAL_SETTINGS_MAX_BYTES))
                throw invalid();
            } catch (e) {
              fail(e);
            }
          });
          entry.resume();
          return;
        }
        const expected = declared.get(path);
        if (!expected || !safePath(path) || expected.bytes !== entry.size) throw invalid();
        if (path === INDEX) {
          if (seen.size !== 2 || entry.size > MAX_METADATA) throw invalid();
          const chunks: Buffer[] = [];
          entry.on("data", (chunk) => chunks.push(Buffer.from(chunk)));
          entry.on("end", () => {
            try {
              const bytes = Buffer.concat(chunks);
              if (createHash("sha256").update(bytes).digest("hex") !== expected.sha256) throw invalid();
              index = validateDiskIndex(JSON.parse(bytes.toString("utf8")));
              const required = audioFiles(index);
              if (required.size + 1 + Number(declared.has(PEDAL_SETTINGS_FILE)) !== manifest!.files.length) throw invalid();
              const hashes = audioHashes(index);
              for (const f of manifest!.files)
                if (
                  f.path !== INDEX && f.path !== PEDAL_SETTINGS_FILE &&
                  (required.get(f.path) !== f.bytes || (hashes.has(f.path) && hashes.get(f.path) !== f.sha256))
                )
                  throw invalid();
            } catch (e) {
              fail(e);
            }
          });
          entry.resume();
          return;
        }
        if (!index) throw invalid();
        const hash = createHash("sha256");
        let count = 0;
        // Parent paths come only from the UUID/track allowlist above.
        const destination = join(stage, path);
        const task = (async () => {
          await mkdir(dirname(destination), { recursive: true });
          await new Promise<void>((resolve, reject) => {
            const output = createWriteStream(destination, { flags: "wx", signal: controller.signal });
            const checked = new Transform({
              transform(chunk, _encoding, callback) {
                count += chunk.length;
                hash.update(chunk);
                callback(null, chunk);
              },
            });
            output.on("error", reject);
            entry.on("error", reject);
            checked.on("error", reject);
            output.on("close", () => (count === expected.bytes && hash.digest("hex") === expected.sha256 ? resolve() : reject(invalid())));
            entry.pipe(checked).pipe(output);
          });
          progress({ phase: "Restoring checked audio", completed: ++completed, total: manifest!.files.length - 1 });
        })();
        pending.push(task);
        void task.catch(fail);
      } catch (e) {
        fail(e);
      }
    });
    input.pipe(parser);
  });
  try {
    await complete;
    await Promise.all(pending);
    if (!manifest || !index || seen.size !== manifest.files.length + 1 || manifest.files.some((f) => !seen.has(f.path))) throw invalid();
    if (declared.has(PEDAL_SETTINGS_FILE) && !(await readPedalSettingsFile(stage))) throw invalid();
    return index;
  } catch (e) {
    controller.abort();
    input.destroy();
    await Promise.allSettled(pending);
    throw e;
  }
}
interface BackupIndexPreview {
  index: DiskIndex;
  hasPedals: boolean;
  pedals?: PedalSettingsFile;
  macros: NonNullable<LibraryBackupPreview["macros"]>;
  toneNames: string[];
}

/** Reads only the manifest, index and any pedal settings before the audio. Older archives list their rig in the manifest. */
export async function readBackupIndex(file: string): Promise<BackupIndexPreview> {
  const input = createReadStream(file);
  const parser = new Parser({ strict: true, maxMetaEntrySize: MAX_METADATA, maxDecompressionRatio: 2048 });
  return new Promise((resolve, reject) => {
    let settled = false;
    let manifest: Manifest | undefined;
    let index: DiskIndex | undefined;
    const pedalEntry = () => manifest?.files.find(({ path }) => path === PEDAL_SETTINGS_FILE);
    const finish = (error?: Error, pedals?: PedalSettingsFile) => {
      if (settled) return;
      settled = true;
      input.destroy();
      parser.abort(error ?? invalid());
      if (error || !index) {
        reject(error ?? invalid());
        return;
      }
      const dependencies = manifest?.portableSet?.dependencies;
      const macros: BackupIndexPreview["macros"] = [];
      const toneNames = new Set<string>();
      for (const entry of Array.isArray(dependencies) ? dependencies : []) {
        for (const macro of Array.isArray(entry?.macros) ? entry.macros : []) {
          if (!macro || typeof macro.code !== "string" || !/^[A-Z][A-Z0-9_]{0,31}$/.test(macro.code) ||
              typeof macro.label !== "string" || macro.label.length > 60 || !Array.isArray(macro.commands) ||
              macro.commands.length > 64 || macro.commands.some((command) => typeof command !== "string" || command.length > 512)) continue;
          macros.push({ code: macro.code, label: macro.label, commands: macro.commands });
        }
        for (const tone of Array.isArray(entry?.tones) ? entry.tones : []) {
          if (tone && typeof tone.name === "string" && tone.name.length <= 200) toneNames.add(tone.name);
        }
      }
      resolve({ index, hasPedals: !!pedalEntry(), pedals, macros, toneNames: [...toneNames] });
    };
    parser.on("error", (e) => finish(e instanceof Error ? e : invalid()));
    input.on("error", (e) => finish(e));
    parser.on("end", () => finish());
    parser.on("entry", (entry: ReadEntry) => {
      const expectedPath = !manifest ? MANIFEST : !index ? INDEX : PEDAL_SETTINGS_FILE;
      if (index && entry.path !== PEDAL_SETTINGS_FILE) return finish();
      if (entry.path !== expectedPath || entry.type !== "File" || entry.size > MAX_METADATA) return finish(invalid());
      const chunks: Buffer[] = [];
      entry.on("data", (chunk) => chunks.push(Buffer.from(chunk)));
      entry.on("end", () => {
        try {
          const bytes = Buffer.concat(chunks);
          const raw = bytes.toString("utf8");
          if (entry.path === MANIFEST) {
            const data = JSON.parse(raw) as Manifest;
            if (!data || data.format !== "vltn-song-library" || ![1, 2, 3, 4, 5].includes(data.version) || !Array.isArray(data.files) || data.files.length > MAX_FILES || data.files.some((file) => !file || typeof file.path !== "string")) throw invalid();
            manifest = data;
          } else {
            const expected = manifest?.files.find(({ path }) => path === entry.path);
            if (!expected || expected.bytes !== bytes.length || createHash("sha256").update(bytes).digest("hex") !== expected.sha256) throw invalid();
            if (entry.path === INDEX) {
              index = validateDiskIndex(JSON.parse(raw));
              if (!pedalEntry()) finish();
            } else finish(undefined, parsePedalSettings(raw));
          }
        } catch (e) {
          finish(e instanceof Error ? e : invalid());
        }
      });
    });
    input.pipe(parser);
  });
}
