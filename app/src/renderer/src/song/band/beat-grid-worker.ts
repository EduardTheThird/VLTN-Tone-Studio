/// <reference lib="webworker" />
// Beat tracking off the window's thread. With the trained tracker's files (spec 183) it runs the model on the mix, on the GPU when it can
// and else on the processor; if the model fails, or without its files, the built-in tracker runs as before.
import { analyseBeats, gridFromModelBeats } from "./beat-grid";
import type { BeatGridMessage, BeatTracker } from "./beat-grid-client";
import { CHUNK, MEL_BINS, trackWithModel, type RunWindow } from "./beat-model";

declare const self: DedicatedWorkerGlobalScope;

const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** Loads the model with onnxruntime-web (WebGPU, else WebAssembly) and returns the call that scores one window. */
async function loadModel(onnx: Uint8Array): Promise<RunWindow> {
  // The asyncify runtime files, as the split and lyrics workers load them, from their own URLs so the runtime's threads start properly.
  const [ort, wasm, mjs] = await Promise.all([
    import("onnxruntime-web/webgpu"),
    import("onnxruntime-web/ort-wasm-simd-threaded.asyncify.wasm?url"),
    import("onnxruntime-web/ort-wasm-simd-threaded.asyncify.mjs?url"),
  ]);
  ort.env.wasm.wasmPaths = { wasm: wasm.default, mjs: mjs.default };
  ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(8, navigator.hardwareConcurrency || 4) : 1;
  let session: Awaited<ReturnType<typeof ort.InferenceSession.create>> | null = null;
  if ("gpu" in navigator) {
    session = await ort.InferenceSession.create(onnx, { executionProviders: ["webgpu"] }).catch(() => null);
  }
  session ??= await ort.InferenceSession.create(onnx, { executionProviders: ["wasm"] });
  const ready = session;
  return async (spect) => {
    const out = await ready.run({ spect: new ort.Tensor("float32", spect, [1, CHUNK, MEL_BINS]) });
    return { beat: out.beat.data as Float32Array, downbeat: out.downbeat.data as Float32Array };
  };
}

self.onmessage = async (event: MessageEvent<BeatGridMessage>) => {
  const { mono, sampleRate, beatsPerBar, chordChanges, tempoHint, lockTempo, model } = event.data;
  let modelError: string | undefined;
  if (model) {
    try {
      const run = await loadModel(model.onnx);
      const found = await trackWithModel(model.mix, sampleRate, model.filterbank, run);
      if (found.beats.length < 2) throw new Error("The trained tracker found no beat.");
      const { grid, meter } = gridFromModelBeats(found, mono, sampleRate, beatsPerBar);
      const tracker: BeatTracker = { kind: "model" };
      self.postMessage({ grid, meter, tracker });
      return;
    } catch (error) {
      modelError = errorText(error);
    }
  }
  try {
    const { grid, meter } = analyseBeats([{ sampleRate, channels: [mono] }], sampleRate, beatsPerBar, chordChanges, { tempoHint, lockTempo });
    const tracker: BeatTracker = { kind: "classic", ...(modelError ? { modelError } : {}) };
    self.postMessage({ grid, meter, tracker });
  } catch (error) {
    self.postMessage({ error: String(error) });
  }
};
