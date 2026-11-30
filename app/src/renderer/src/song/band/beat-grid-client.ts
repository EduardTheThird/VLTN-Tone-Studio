// Runs the beat tracker in a worker so a long song does not block the window. The job can be cancelled: cancelling ends the worker at
// once, so a song that is closed or re-split during analysis does not keep a thread busy.

import type { PcmAudio } from "../types";
import { monoSum, type BeatGrid, type MeterEstimate, type TempoHintOptions } from "./beat-grid";

export interface BeatGridRequest extends TempoHintOptions {
  sources: readonly PcmAudio[];
  sampleRate: number;
  beatsPerBar: number;
  /** Chord change times, in seconds of the same audio */
  chordChanges?: number[];
  /**
   * The trained tracker's files (spec 183), or null when they are not downloaded. When given, the worker tracks `mix` (the whole song,
   * as the model was trained on) with the model, and falls back to the built-in tracker on `sources` if the model fails. A typed tempo
   * always uses the built-in tracker, which follows it.
   */
  loadModel?: () => Promise<BeatModelFiles | null>;
  /** The song's mix, for the trained tracker. */
  mix?: PcmAudio;
}

/** The trained tracker's model and its mel filterbank. */
export interface BeatModelFiles {
  onnx: Uint8Array;
  filterbank: Float32Array;
}

/** What the worker receives. The stems are already summed, so only one mono buffer is sent, and it is transferred, not copied. */
export interface BeatGridMessage extends TempoHintOptions {
  mono: Float32Array;
  sampleRate: number;
  beatsPerBar: number;
  chordChanges?: number[];
  /** The trained tracker and the mono mix it reads. */
  model?: BeatModelFiles & { mix: Float32Array };
}

/** Which tracker made a grid: the trained model, or the built-in one (with why the model was not used, when it was meant to be). */
export interface BeatTracker {
  kind: "model" | "classic";
  modelError?: string;
}

export interface BeatGridJob {
  /** Resolves with the grid, or rejects with an AbortError after `cancel`. */
  done: Promise<BeatGrid>;
  /** The meter the beats fall into. Resolves with null when the job fails or is cancelled. */
  meter: Promise<MeterEstimate | null>;
  /** Which tracker made the grid. Resolves with null when the job fails or is cancelled. */
  tracker: Promise<BeatTracker | null>;
  cancel(): void;
}

/** The mean of the channels, at the recording's own level: the trained tracker reads level as it was trained, so it is not normalised. */
export function channelMean(audio: PcmAudio): Float32Array {
  const length = audio.channels[0]?.length ?? 0;
  const mono = new Float32Array(length);
  for (const channel of audio.channels) {
    for (let i = 0; i < length; i++) mono[i] += (channel[i] ?? 0) / audio.channels.length;
  }
  return mono;
}

/**
 * Starts beat tracking in a worker. Call it while playback is stopped: summing the sources to mono loops over the whole song on the
 * calling thread. Never call it during playback.
 */
export function startBeatGrid(request: BeatGridRequest): BeatGridJob {
  const mono = monoSum(request.sources);
  const message: BeatGridMessage = {
    mono,
    sampleRate: request.sampleRate,
    beatsPerBar: request.beatsPerBar,
    chordChanges: request.chordChanges,
    tempoHint: request.tempoHint,
    lockTempo: request.lockTempo,
  };
  const worker = new Worker(new URL("./beat-grid-worker.ts", import.meta.url), { type: "module" });
  let rejectDone: (error: Error) => void = () => {},
    resolveMeter: (meter: MeterEstimate | null) => void = () => {},
    resolveTracker: (tracker: BeatTracker | null) => void = () => {};
  let cancelled = false;
  const meter = new Promise<MeterEstimate | null>((resolve) => (resolveMeter = resolve));
  const tracker = new Promise<BeatTracker | null>((resolve) => (resolveTracker = resolve));
  const done = new Promise<BeatGrid>((resolve, reject) => {
    rejectDone = reject;
    worker.onmessage = (event: MessageEvent<{ grid?: BeatGrid; meter?: MeterEstimate; tracker?: BeatTracker; error?: string }>) => {
      worker.terminate();
      resolveMeter(event.data.meter ?? null);
      resolveTracker(event.data.grid ? (event.data.tracker ?? { kind: "classic" }) : null);
      if (event.data.error || !event.data.grid) reject(new Error(event.data.error || "Beat tracking returned no grid."));
      else resolve(event.data.grid);
    };
    worker.onerror = () => {
      worker.terminate();
      resolveMeter(null);
      resolveTracker(null);
      reject(new Error("Beat tracking could not finish."));
    };
  });
  const useModel = request.loadModel && request.mix && !request.tempoHint;
  if (!useModel) worker.postMessage(message, [mono.buffer]);
  else {
    // The model files come from the host first. A failure to read them is not an error: the built-in tracker runs instead.
    void request
      .loadModel!()
      .catch(() => null)
      .then((files) => {
        if (cancelled) return;
        if (!files) return worker.postMessage(message, [mono.buffer]);
        const mix = channelMean(request.mix!);
        worker.postMessage({ ...message, model: { ...files, mix } }, [mono.buffer, mix.buffer]);
      });
  }
  return {
    done,
    meter,
    tracker,
    cancel() {
      cancelled = true;
      worker.terminate();
      resolveMeter(null);
      resolveTracker(null);
      const error = new Error("Beat tracking was cancelled.");
      error.name = "AbortError";
      rejectDone(error);
    },
  };
}
