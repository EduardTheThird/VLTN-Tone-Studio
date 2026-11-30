import { app, shell } from "electron";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { RECORDING_LIMITS, type RecordingNotes } from "@shared/host/recordings";
import { HostError } from "@shared/ipc";
import { handle } from "./handle";
import { RecordingStore, validFormat } from "./recordings-store";

const isId = (value: unknown): value is string => typeof value === "string" && /^[0-9a-f-]{36}$/.test(value);

function bytesOf(value: unknown): Uint8Array | null {
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  if (ArrayBuffer.isView(value)) return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
  return null;
}

/** Only the fields a note may hold, with their types checked, so nothing else from the renderer reaches the disk. */
function cleanNotes(raw: unknown): RecordingNotes | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const notes = raw as Record<string, unknown>;
  const clean: RecordingNotes = {};
  if (typeof notes.song === "string") clean.song = notes.song.slice(0, 200);
  if (typeof notes.songPosition === "number" && Number.isFinite(notes.songPosition)) clean.songPosition = notes.songPosition;
  if (Array.isArray(notes.channelNames)) clean.channelNames = notes.channelNames.filter((n) => typeof n === "string").slice(0, 32).map((n) => n.slice(0, 40));
  if (Array.isArray(notes.sections))
    clean.sections = notes.sections
      .filter((s): s is { name: string; start: number } => !!s && typeof s.name === "string" && typeof s.start === "number" && Number.isFinite(s.start))
      .slice(0, 200)
      .map(({ name, start }) => ({ name: name.slice(0, 80), start }));
  return clean;
}

/** The IPC for show and practice recordings. Files live in userData/recordings; the renderer never names a path. */
export function registerRecordingsIpc(): RecordingStore {
  const root = join(app.getPath("userData"), "recordings");
  const store = new RecordingStore(root);

  handle("recordings:start", (_e, name: unknown, format: unknown, notes: unknown) => {
    if (typeof name !== "string" || name.length > RECORDING_LIMITS.maxNameLength * 2) throw new HostError("invalid", "Bad recording name");
    if (!validFormat(format)) throw new HostError("invalid", "Bad recording format");
    return store.start(name, format, cleanNotes(notes));
  });
  handle("recordings:append", (_e, id: unknown, bytes: unknown) => {
    const data = bytesOf(bytes);
    if (!isId(id) || !data) throw new HostError("invalid", "Bad recording block");
    return store.append(id, data);
  });
  handle("recordings:finish", (_e, id: unknown) => {
    if (!isId(id)) throw new HostError("invalid", "Bad recording id");
    return store.finish(id);
  });
  handle("recordings:cancel", (_e, id: unknown) => {
    if (!isId(id)) throw new HostError("invalid", "Bad recording id");
    return store.cancel(id);
  });
  handle("recordings:reveal", async () => {
    await mkdir(root, { recursive: true });
    const error = await shell.openPath(root);
    if (error) throw new HostError("internal", error);
  });
  return store;
}
