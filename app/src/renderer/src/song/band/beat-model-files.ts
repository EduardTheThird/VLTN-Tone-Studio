// Reads the trained beat tracker's files from the host (spec 183). They are downloaded from Settings like the split models; until then
// the analysis uses the built-in tracker.
import { host } from "@/host";
import { BEAT_THIS_FILTERBANK, BEAT_THIS_MODEL } from "@shared/host/song";
import type { BeatModelFiles } from "./beat-grid-client";

/** Whether both of the trained tracker's files are downloaded. */
export async function beatModelDownloaded(): Promise<boolean> {
  const have = new Set(await host.song.downloadedFiles());
  return have.has(BEAT_THIS_MODEL.file) && have.has(BEAT_THIS_FILTERBANK.file);
}

/** The trained tracker's model and filterbank, or null when they are not downloaded. */
export async function loadBeatModel(): Promise<BeatModelFiles | null> {
  if (!(await beatModelDownloaded())) return null;
  const [onnx, bank] = await Promise.all([host.song.modelFile(BEAT_THIS_MODEL.file), host.song.modelFile(BEAT_THIS_FILTERBANK.file)]);
  // The filterbank file is little-endian float32, as every computer the app runs on stores it. Copied so the floats are aligned.
  const filterbank = new Float32Array(bank.slice().buffer);
  return { onnx, filterbank };
}
