// Spec 214: the RC-10R lost its MIDI while its drums played. No Stop reached it, and a connected port upstream cannot prove a pedal
// downstream stopped, so it may still be playing. Until the performer says it is silent (or cues are armed again and the pedal is driven
// once more), a song that chose the pedal keeps its fallback drums off, so the set never plays two drummers at once. Nothing is sent to
// the pedal to stop it: a toggle fired blind could start it instead.

import { create } from "zustand";

interface PedalDrumsCheck {
  /** When the pedal's drums became uncertain (ms), or null while nothing is in doubt. */
  since: number | null;
  /** Marks the pedal's drums as possibly still playing. */
  mark: (at?: number) => void;
  /** The performer heard it stop, or cues drive it again. */
  clear: () => void;
}

export const usePedalDrumsCheck = create<PedalDrumsCheck>()((set, get) => ({
  since: null,
  mark: (at = Date.now()) => {
    if (get().since === null) set({ since: at });
  },
  clear: () => {
    if (get().since !== null) set({ since: null });
  },
}));
