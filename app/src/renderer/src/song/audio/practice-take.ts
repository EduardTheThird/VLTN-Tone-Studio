import { encodeWav } from "@/song/wav";
import type { CaptureBlock } from "./mixer-input";

/*
 * A practice take (pure collector): the chosen mixer channels recorded over a song, lined up with the song by the shared audio clock.
 * Each block's song position is the player's position at that clock time, so the take starts where the song was when recording began,
 * with silence before it. The finished take is a WAV file that the song adds as a track of its own, to solo against the original part
 * or mute in turn.
 */
export class PracticeTake {
  private blocks: { position: number; samples: Float32Array[] }[] = [];

  constructor(
    readonly sampleRate: number,
    /** The input channels to keep: one for a mono take, two for stereo */
    readonly channels: readonly number[],
    /** The song position, in seconds, that plays at a clock time */
    private readonly positionAt: (time: number) => number,
  ) {}

  add(block: CaptureBlock): void {
    const samples = this.channels.map((c) => block.samples[c] ?? new Float32Array(block.samples[0]?.length ?? 0));
    this.blocks.push({ position: this.positionAt(block.time), samples });
  }

  get seconds(): number {
    return this.blocks.reduce((n, b) => n + (b.samples[0]?.length ?? 0), 0) / this.sampleRate;
  }

  /** The take as channels from song position zero: blocks are placed at their own positions, so a dropout leaves a gap, not a shift. */
  pcm(): Float32Array[] {
    if (!this.blocks.length) return this.channels.map(() => new Float32Array(0));
    const end = Math.max(...this.blocks.map((b) => Math.round(b.position * this.sampleRate) + (b.samples[0]?.length ?? 0)));
    const out = this.channels.map(() => new Float32Array(Math.max(0, end)));
    for (const { position, samples } of this.blocks) {
      const at = Math.round(position * this.sampleRate);
      samples.forEach((s, c) => {
        if (at >= 0) out[c].set(s.subarray(0, Math.max(0, out[c].length - at)), at);
        else if (-at < s.length) out[c].set(s.subarray(-at), 0);
      });
    }
    return out;
  }

  /** The take as a 24-bit WAV file named for the track list. */
  file(name: string): File {
    const bytes = encodeWav({ sampleRate: this.sampleRate, channels: this.pcm() }, 24);
    return new File([new Uint8Array(bytes)], `${name}.wav`, { type: "audio/wav" });
  }
}
