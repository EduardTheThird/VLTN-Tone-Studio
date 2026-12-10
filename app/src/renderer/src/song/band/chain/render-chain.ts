// Offline render of a part's tone chain (captures through the NAM engine, IRs through convolvers). It lives with the band code so the
// song and band features need nothing from the capture editor's screen.
import type { NamNode } from "neural-amp-modeler-wasm/engine";
import {
  connectChain,
  tailFrames,
  type CaptureStage,
  type GraphStage,
} from "./chain-graph";
import {
  SAMPLE_RATE,
  SLIM_SIZE,
  createNode,
  registerWorklet,
} from "./nam-runtime";

/**
 * Offline render of a bass tone chain (spec 89): the stages in order through one OfflineAudioContext at SAMPLE_RATE. The output runs past
 * the input by the IRs' tails (chain-graph.ts), so the caller crops it. With `fast`, captures render at their Lite size where the file has
 * one (a file without one plays as usual).
 */
export async function renderChainOffline(
  stages: GraphStage[],
  input: Float32Array,
  fast: boolean,
): Promise<Float32Array> {
  const frames = input.length;
  const ctx = new OfflineAudioContext(
    1,
    frames + tailFrames(stages),
    SAMPLE_RATE,
  );
  await registerWorklet(ctx);
  const captures = new Map<GraphStage, NamNode>();
  for (const stage of stages) {
    if (stage.type === "capture")
      captures.set(
        stage,
        await createNode(
          ctx,
          stage.model,
          fast ? SLIM_SIZE.lite : SLIM_SIZE.full,
        ),
      );
  }
  const buffer = ctx.createBuffer(1, frames, SAMPLE_RATE);
  buffer.copyToChannel(input as Float32Array<ArrayBuffer>, 0);
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  const { output } = connectChain(
    ctx,
    src,
    stages,
    SAMPLE_RATE,
    (stage: CaptureStage) => captures.get(stage)!,
  );
  output.connect(ctx.destination);
  src.start();
  const out = await ctx.startRendering();
  for (const nam of captures.values()) void nam.dispose();
  return out.getChannelData(0).slice();
}
