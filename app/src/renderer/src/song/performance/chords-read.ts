// Reads a song's chords with the trained chord model (spec 184), and with the templates when the model cannot run, so the chords are
// always read. Shared by the analysis's chord worker and the harmony worker.
import { chordModel } from "../analysis/chord-model-session";
import type { RunChordWindow } from "../analysis/chord-model";
import { detectChords, detectChordsWithModel, type Chord, type ChordsInput } from "./chords";

/** Which reader found the chords. */
export type ChordDetector = "model" | "templates";

export interface ChordReading {
  chords: Chord[];
  detector: ChordDetector;
  /** Why the model was not used, when it failed. */
  modelError?: string;
}

export async function readChords(input: ChordsInput, loadModel: () => Promise<RunChordWindow> = chordModel): Promise<ChordReading> {
  let modelError: string;
  try {
    const run = await loadModel();
    return { chords: await detectChordsWithModel(input, run), detector: "model" };
  } catch (error) {
    modelError = error instanceof Error ? error.message : String(error);
  }
  return { chords: detectChords(input), detector: "templates", modelError };
}
