import { interleave24, type RecordingNotes, type RecordingsApi } from "@shared/host/recordings";
import type { CaptureBlock } from "./mixer-input";

/*
 * Records the mixer's inputs song by song. A take opens when a song starts playing and closes when it stops, so a set becomes one WAV
 * per song in the recordings folder, each with a note of the song, the song position of its first sample and the sections. Blocks are
 * streamed to the desktop app as they arrive, so memory stays flat however long the set runs. A write that fails stops the take and
 * says so; the music never waits on the disk.
 */

export type ShowRecorderState = { kind: "idle" } | { kind: "recording"; name: string; seconds: number } | { kind: "error"; message: string };

export class ShowRecorder {
  private id: Promise<string> | null = null;
  private frames = 0;
  private name = "";
  private failed = false;

  constructor(
    private readonly api: RecordingsApi,
    private readonly sampleRate: number,
    private readonly channels: number,
    private readonly onState: (state: ShowRecorderState) => void,
  ) {}

  get recording(): boolean {
    return this.id !== null;
  }

  /** Opens a take. A take already open is finished first. */
  begin(name: string, notes: RecordingNotes): void {
    if (this.id) this.end();
    this.name = name;
    this.frames = 0;
    this.failed = false;
    this.id = this.api.start(name, { sampleRate: this.sampleRate, channels: this.channels }, notes);
    this.id.catch((e) => this.fail(e));
    this.onState({ kind: "recording", name, seconds: 0 });
  }

  /** Appends one block of the input. Ignored when no take is open. */
  write(block: CaptureBlock): void {
    const id = this.id;
    if (!id || this.failed) return;
    const samples = block.samples.slice(0, this.channels);
    while (samples.length < this.channels) samples.push(new Float32Array(block.samples[0]?.length ?? 0));
    const bytes = interleave24(samples);
    if (!bytes.byteLength) return;
    this.frames += samples[0].length;
    void id.then((open) => this.api.append(open, bytes)).catch((e) => this.fail(e));
    this.onState({ kind: "recording", name: this.name, seconds: this.frames / this.sampleRate });
  }

  /** Closes the take and resolves to its file, or null when none was open or it failed. */
  async end(): Promise<string | null> {
    const id = this.id;
    this.id = null;
    if (!id) return null;
    try {
      const open = await id;
      if (this.failed) {
        await this.api.cancel(open).catch(() => undefined);
        return null;
      }
      const path = await this.api.finish(open);
      this.onState({ kind: "idle" });
      return path;
    } catch (e) {
      this.fail(e);
      return null;
    }
  }

  private fail(e: unknown): void {
    if (this.failed) return;
    this.failed = true;
    this.onState({ kind: "error", message: `Recording stopped: ${e instanceof Error ? e.message : String(e)}` });
  }
}

/** The file name of a take: its place in the set and the title, "03 Confession". */
export function takeName(title: string, position?: number): string {
  return position === undefined ? title : `${String(position + 1).padStart(2, "0")} ${title}`;
}
