/// <reference lib="webworker" />
// Runs the lyrics aligner's acoustic model (spec 185) on short pieces of the vocals, one per lyric line, and places each line's words.
// transformers.js downloads the model on first use and caches it, as it does the transcriber.
import { hasWebGpuAdapter, wasmThreads } from "./lyrics-options";
import {
  ALIGNER_REPO,
  ALIGNER_REVISION,
  forcedAlign,
  lineTokens,
  logSoftmax,
  wordsOfPath,
  type AlignedWord,
} from "./lyrics-force-align";

declare const self: DedicatedWorkerGlobalScope;

/** One lyric line to place: 16 kHz mono vocals around where the line should be, and the line's words. */
export interface AlignPiece {
  audio: Float32Array;
  text: string;
}

/** The words of each piece's line, in seconds from the piece's start, and how well they fit; null when the line could not be placed. */
export type AlignReply = { status?: string; error?: string; lines?: ({ words: AlignedWord[]; score: number } | null)[] };

/** The model's letters (its vocab.json): `<pad>` is the CTC blank, `|` separates words. */
const VOCAB: Record<string, number> = {
  "<pad>": 0, "<s>": 1, "</s>": 2, "<unk>": 3, "|": 4, E: 5, T: 6, A: 7, O: 8, N: 9, I: 10, H: 11, S: 12, R: 13, D: 14, L: 15, U: 16,
  M: 17, W: 18, C: 19, F: 20, G: 21, Y: 22, P: 23, B: 24, V: 25, K: 26, "'": 27, X: 28, J: 29, Q: 30, Z: 31,
};

self.onmessage = async (event: MessageEvent<{ pieces: AlignPiece[] }>) => {
  const post = (reply: AlignReply) => self.postMessage(reply);
  try {
    const [{ env, AutoModelForCTC, AutoProcessor }, { default: wasm }, { default: mjs }] = await Promise.all([
      import("@huggingface/transformers"),
      import("onnxruntime-web/ort-wasm-simd-threaded.asyncify.wasm?url"),
      import("onnxruntime-web/ort-wasm-simd-threaded.asyncify.mjs?url"),
    ]);
    env.allowLocalModels = false;
    env.backends.onnx.wasm!.wasmPaths = { wasm, mjs };
    env.backends.onnx.wasm!.numThreads = wasmThreads(self.crossOriginIsolated, navigator.hardwareConcurrency);
    env.backends.onnx.wasm!.proxy = false;
    const progress_callback = (p: { status: string; progress?: number; file?: string }) => {
      if (p.status === "progress") post({ status: `Downloading lyrics aligner: ${Math.round(p.progress ?? 0)}% (${p.file})` });
    };
    const processor = await AutoProcessor.from_pretrained(ALIGNER_REPO, { revision: ALIGNER_REVISION, progress_callback });
    // Full precision: the model is small, and the letter scores decide where each word lands.
    const webgpu = await hasWebGpuAdapter(navigator.gpu);
    const load = (device: "webgpu" | "wasm") =>
      AutoModelForCTC.from_pretrained(ALIGNER_REPO, { revision: ALIGNER_REVISION, device, dtype: "fp32", progress_callback });
    const model = webgpu ? await load("webgpu").catch(() => load("wasm")) : await load("wasm");
    const { pieces } = event.data;
    const lines: AlignReply["lines"] = [];
    for (let i = 0; i < pieces.length; i++) {
      post({ status: `Placing the lyrics in the vocals, line ${i + 1} of ${pieces.length}…` });
      const line = lineTokens(pieces[i].text, VOCAB);
      if (!line.ids.length || pieces[i].audio.length < 1600) {
        lines.push(null);
        continue;
      }
      const inputs = await processor(pieces[i].audio);
      const { logits } = await model(inputs);
      const [, , vocabulary] = logits.dims as number[];
      const logProbs = logSoftmax(Float32Array.from(logits.data as Float32Array), vocabulary);
      const path = forcedAlign(logProbs, vocabulary, line.ids);
      lines.push(path ? { words: wordsOfPath(line, path), score: path.score } : null);
    }
    await model.dispose();
    post({ lines });
  } catch (error) {
    post({ error: error instanceof Error ? error.message : String(error) });
  }
};
