import type { ChordsInput } from "./chords";
import { readChords } from "./chords-read";

self.onmessage = async (event: MessageEvent<ChordsInput>) => {
  try {
    self.postMessage(await readChords(event.data));
  } catch (error) {
    self.postMessage({ error: String(error) });
  }
};
