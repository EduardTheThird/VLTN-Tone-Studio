/// <reference lib="webworker" />
// Opens an ONNX model with onnxruntime-web inside a worker, on the processor (WebAssembly). The analysis models run there, not on the GPU:
// in the app the trained beat tracker read a song far off its tempo, mostly in double time, while WebAssembly and the reference runtime
// both read the same audio at its tempo, so WebGPU's results are not trusted for analysis. The runtime's asyncify files are loaded from their own URLs, as the split and lyrics workers load them, so its threads
// start properly.

declare const self: DedicatedWorkerGlobalScope;

export type OnnxRuntime = typeof import("onnxruntime-web/webgpu");
export type OnnxSession = Awaited<ReturnType<OnnxRuntime["InferenceSession"]["create"]>>;

/** The runtime and a session for `onnx`. */
export async function openOnnxSession(onnx: Uint8Array): Promise<{ ort: OnnxRuntime; session: OnnxSession }> {
  const [ort, wasm, mjs] = await Promise.all([
    import("onnxruntime-web/webgpu"),
    import("onnxruntime-web/ort-wasm-simd-threaded.asyncify.wasm?url"),
    import("onnxruntime-web/ort-wasm-simd-threaded.asyncify.mjs?url"),
  ]);
  ort.env.wasm.wasmPaths = { wasm: wasm.default, mjs: mjs.default };
  ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(8, navigator.hardwareConcurrency || 4) : 1;
  const session = await ort.InferenceSession.create(onnx, { executionProviders: ["wasm"] });
  return { ort, session };
}
