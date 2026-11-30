/// <reference lib="webworker" />
// Loads the bundled chord model (spec 184) once per worker and returns the call that runs one window of it.
import modelUrl from "./models/btc_large_voca.onnx?url";
import { MODEL_CLASSES, MODEL_FRAMES, type RunChordWindow } from "./chord-model";
import { CQT_BINS } from "./cqt";
import { openOnnxSession } from "./onnx-session";

let loading: Promise<RunChordWindow> | null = null;

async function load(): Promise<RunChordWindow> {
  const response = await fetch(modelUrl);
  if (!response.ok) throw new Error(`The chord model could not be read (${response.status}).`);
  const { ort, session } = await openOnnxSession(new Uint8Array(await response.arrayBuffer()));
  return async (feature) => {
    const out = await session.run({ feature: new ort.Tensor("float32", feature, [1, MODEL_FRAMES, CQT_BINS]) });
    const logs = out.log_probs.data as Float32Array;
    if (logs.length !== MODEL_FRAMES * MODEL_CLASSES) throw new Error("The chord model gave an unexpected answer.");
    return logs;
  };
}

/** The chord model, loaded on first use. A failed load is not kept, so the next song tries again. */
export function chordModel(): Promise<RunChordWindow> {
  loading ??= load().catch((error) => {
    loading = null;
    throw error;
  });
  return loading;
}
