import { RubberBandInterface } from "rubberband-wasm";
import wasmUrl from "rubberband-wasm/dist/rubberband.wasm?url";
import { stretchPcm, type StretchSettings } from "./stretch";
import { stretchPcmRubberBand } from "./stretch-rb";
import type { PcmAudio } from "../types";

// Renders one stem's stretch and pitch shift off the main thread. The stem's buffers are transferred in and out, so a long song is
// copied once by the client and never blocks the renderer while it is processed. Rubber Band's finer engine renders it (spec 187); if its
// WebAssembly cannot be loaded or the render fails, SoundTouch (stretch.ts) renders it instead, so a speed change always plays.

export interface StretchRequest {
  id: number;
  pcm: PcmAudio;
  settings: StretchSettings;
}

export type StretchReply = { id: number; pcm: PcmAudio } | { id: number; error: string };

let engine: Promise<RubberBandInterface> | null = null;
const load = () =>
  (engine ??= fetch(wasmUrl).then(async (r) => {
    if (!r.ok) throw new Error(`The time-stretcher couldn't be loaded (${r.status})`);
    return RubberBandInterface.initialize(await WebAssembly.compile(await r.arrayBuffer()));
  }));

async function render(pcm: PcmAudio, settings: StretchSettings): Promise<PcmAudio> {
  try {
    return stretchPcmRubberBand(await load(), pcm, settings);
  } catch (error) {
    console.warn("Rubber Band stretch failed; using SoundTouch instead.", error);
    return stretchPcm(pcm, settings);
  }
}

self.onmessage = async (event: MessageEvent<StretchRequest>) => {
  const { id, pcm, settings } = event.data;
  try {
    const out = await render(pcm, settings);
    self.postMessage({ id, pcm: out } satisfies StretchReply, out.channels.map((channel) => channel.buffer));
  } catch (error) {
    self.postMessage({ id, error: error instanceof Error ? error.message : String(error) } satisfies StretchReply);
  }
};
