import type { BandState } from "./use-band-state";
import type { BandEdits } from "./use-band-edits";
import type { BandGeneration } from "./use-band-generation";
import type { BandPreview } from "./use-band-preview";
import type { BandActions } from "./use-band-actions";

/** Everything the Band panel's hooks hold, for the components that draw it. */
export type BandModel = BandState & BandEdits & BandGeneration & BandPreview & BandActions;
