// Recordings streamed from the renderer: each one is a WAV file that grows as blocks arrive. The header is written first with a zero
// length and corrected when the recording finishes, so a crash leaves a file most players still open (its length reads as zero, and
// the samples are all there). Files go in a folder per day, named after the song, with a JSON note beside each.
import { randomUUID } from "node:crypto";
import { mkdir, open, rm, writeFile, type FileHandle } from "node:fs/promises";
import { join } from "node:path";
import { RECORDING_LIMITS, recordingFileName, wavHeader24, type RecordingFormat, type RecordingNotes } from "@shared/host/recordings";

interface Open {
  path: string;
  file: FileHandle;
  format: RecordingFormat;
  bytes: number;
  /** Appends run one after another, so blocks land in order even when the renderer does not wait */
  queue: Promise<void>;
}

const pad = (n: number) => String(n).padStart(2, "0");

export function validFormat(format: unknown): format is RecordingFormat {
  if (!format || typeof format !== "object") return false;
  const { sampleRate, channels } = format as Partial<RecordingFormat>;
  return (
    Number.isInteger(sampleRate) &&
    (sampleRate as number) >= RECORDING_LIMITS.minRate &&
    (sampleRate as number) <= RECORDING_LIMITS.maxRate &&
    Number.isInteger(channels) &&
    (channels as number) >= 1 &&
    (channels as number) <= RECORDING_LIMITS.maxChannels
  );
}

export class RecordingStore {
  readonly #open = new Map<string, Open>();

  constructor(
    readonly root: string,
    private readonly now: () => Date = () => new Date(),
  ) {}

  /** A path in today's folder that no other file uses: "03 Burn.wav", then "03 Burn (2).wav". */
  async #freePath(name: string): Promise<string> {
    const day = this.now();
    const dir = join(this.root, `${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}`);
    await mkdir(dir, { recursive: true });
    const base = recordingFileName(name);
    for (let n = 1; n < 1000; n++) {
      const path = join(dir, `${base}${n === 1 ? "" : ` (${n})`}.wav`);
      try {
        const handle = await open(path, "wx");
        await handle.close();
        return path;
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
      }
    }
    throw new Error("Too many recordings with this name today.");
  }

  async start(name: string, format: RecordingFormat, notes?: RecordingNotes): Promise<string> {
    const path = await this.#freePath(name);
    const file = await open(path, "w");
    await file.write(wavHeader24(format, 0), 0, 44, 0);
    if (notes) await writeFile(path.replace(/\.wav$/, ".json"), JSON.stringify({ ...notes, format }, null, 2));
    const id = randomUUID();
    this.#open.set(id, { path, file, format, bytes: 0, queue: Promise.resolve() });
    return id;
  }

  #get(id: string): Open {
    const recording = this.#open.get(id);
    if (!recording) throw new Error("That recording is not open.");
    return recording;
  }

  append(id: string, bytes: Uint8Array): Promise<void> {
    const recording = this.#open.get(id);
    if (!recording) return Promise.reject(new Error("That recording is not open."));
    const frame = recording.format.channels * 3;
    if (bytes.byteLength === 0 || bytes.byteLength > RECORDING_LIMITS.maxBlockBytes || bytes.byteLength % frame !== 0)
      return Promise.reject(new Error("A recording block must hold whole frames."));
    if (recording.bytes + bytes.byteLength > RECORDING_LIMITS.maxDataBytes) return Promise.reject(new Error("The recording reached the 4 GB WAV limit."));
    const at = 44 + recording.bytes;
    recording.bytes += bytes.byteLength;
    recording.queue = recording.queue.then(async () => {
      await recording.file.write(bytes, 0, bytes.byteLength, at);
    });
    return recording.queue;
  }

  async finish(id: string): Promise<string> {
    const recording = this.#get(id);
    this.#open.delete(id);
    try {
      await recording.queue;
      await recording.file.write(wavHeader24(recording.format, recording.bytes), 0, 44, 0);
    } finally {
      await recording.file.close();
    }
    return recording.path;
  }

  async cancel(id: string): Promise<void> {
    const recording = this.#open.get(id);
    if (!recording) return;
    this.#open.delete(id);
    await recording.queue.catch(() => undefined);
    await recording.file.close();
    await rm(recording.path, { force: true });
    await rm(recording.path.replace(/\.wav$/, ".json"), { force: true });
  }

  /** Finishes every open recording, for the app quitting mid-song. */
  async finishAll(): Promise<void> {
    await Promise.all([...this.#open.keys()].map((id) => this.finish(id).catch(() => undefined)));
  }
}
