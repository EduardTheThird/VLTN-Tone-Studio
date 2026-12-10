// The NAM wasm engine (neural-amp-modeler-wasm) in an AudioWorklet: loading the worklet once per context and creating a model node.
// Shared by the band's part-tone renders (render-chain.ts) and the capture editor's audition.
import { NamNode } from "neural-amp-modeler-wasm/engine";
import workletUrl from "neural-amp-modeler-wasm/dist/engine/nam-worklet.js?url";
import wasmUrl from "neural-amp-modeler-wasm/dist/engine/nam-engine.wasm?url";

export const SAMPLE_RATE = 48000;
/** Below the 0.5 breakpoint selects the Lite submodel; negative = the full model (NAM core semantics). */
export const SLIM_SIZE = { full: -1, lite: 0.25 } as const;

let wasmBytes: Promise<ArrayBuffer> | null = null;
const fetchWasm = () =>
  (wasmBytes ??= fetch(wasmUrl).then((r) => {
    if (!r.ok)
      throw new Error(`The audio engine couldn't be loaded (${r.status})`);
    return r.arrayBuffer();
  }));

let requestId = 1_000_000_000; // above the package's own counter, so ids never collide on a node

/** A NAM node in `ctx` with the model in `text` loaded at `slimSize`. The context's worklet must be registered first. */
export async function createNode(
  ctx: BaseAudioContext,
  text: string,
  slimSize: number,
): Promise<NamNode> {
  const node = new NamNode(ctx);
  await node.request({
    type: "init",
    requestId: requestId++,
    wasmBytes: await fetchWasm(),
  });
  await node.loadModel(text, { slimSize });
  return node;
}

/** Each context loads the worklet module once. */
const registered = new WeakMap<BaseAudioContext, Promise<void>>();
export function registerWorklet(ctx: BaseAudioContext): Promise<void> {
  let p = registered.get(ctx);
  if (!p) {
    if (!ctx.audioWorklet)
      return Promise.reject(
        new Error(
          "Audio worklets aren't available here (they need a secure context).",
        ),
      );
    p = ctx.audioWorklet.addModule(workletUrl);
    registered.set(ctx, p);
  }
  return p;
}
