import { create } from "zustand";

// Show-day drill (spec 204): faults the app stages through its own fault handling, so the performer can practise the response
// without pulling cables. Drill mode is never saved, can't be switched on while a set plays, and the stage strip says DRILL in
// amber while it is on, so a staged fault can never be mistaken for a real one.

export const DRILL_FAULTS = ["main", "midi", "sleep", "late"] as const;
export type DrillFault = (typeof DRILL_FAULTS)[number];

export const DRILL_LABELS: Record<DrillFault, { label: string; expect: string }> = {
  main: { label: "Lose the Main output", expect: "Playback pauses and offers to continue on the fallback output." },
  midi: { label: "Lose the MIDI output", expect: "Cues disarm with a fault; after 3 s the output returns and re-arms if Send cues is on." },
  sleep: {
    label: "Sleep and wake",
    expect: "A playing song pauses and waits for you with cues off; a stopped one only reopens MIDI, and an armed output re-arms or says to reconnect.",
  },
  late: { label: "Drop late MIDI", expect: "The stage strip shows MIDI degraded with 3 late commands dropped." },
};

interface DrillState {
  on: boolean;
  setOn(on: boolean, setPlaying: boolean): void;
}

export const useDrill = create<DrillState>()((set) => ({
  on: false,
  setOn: (on, setPlaying) => {
    if (on && setPlaying) throw new Error("Stop the set before starting a drill.");
    set({ on });
  },
}));
