import type { BusName } from "@/song/audio/outputs";
import type { RigCard } from "./my-rig";
import { rigToggle } from "./my-rig";
import { RHYTHM_PEDAL_ID, type RhythmControls } from "./rhythm-automation";

/*
 * The line check (pure plan): one pass over every output and pedal before a show, so a missing cable or a wrong channel is found at
 * soundcheck and not in the first song. Audio steps play numbered beeps on one output each (one on Main left, two on Main right, three
 * on the click), which can be named at the desk or in the headphones without looking at the screen. MIDI steps send a short,
 * reversible message to one pedal and undo it: the TimeLine engages then bypasses, the SY-200 switches twice, the RC-10R starts its
 * rhythm and stops it. The performer marks each step heard or not; the app cannot hear the room, and only the GP-180 answers on MIDI.
 */

export type LineCheckStep =
  | { id: string; kind: "audio"; label: string; expect: string; bus: BusName; side: "left" | "right" | "both"; beeps: number }
  | { id: string; kind: "midi"; label: string; expect: string; first: number[][]; then?: number[][]; afterMs?: number };

export interface LineCheckInput {
  /** Whether the click has outputs of its own (its own device or pair), so it gets its own step */
  privateClick: boolean;
  /** The rig pedals, as My rig builds them */
  cards: readonly Pick<RigCard, "profile" | "channel">[];
  /** The rig's assignments, for the TimeLine and SY-200 switches */
  assignments: Record<string, number>;
  /** The RC-10R controls, when it is in the rig */
  rhythm?: RhythmControls;
}

/** How long the RC-10R rhythm and each pedal's changed state last before the step undoes it */
export const UNDO_MS = 2000;

/** The steps in order: audio first, so the volume is set before a pedal makes a sound. */
export function lineCheckSteps({ privateClick, cards, assignments, rhythm }: LineCheckInput): LineCheckStep[] {
  const steps: LineCheckStep[] = [
    { id: "main-left", kind: "audio", label: "Main left", expect: "One beep, on the left of the PA or your mix only.", bus: "main", side: "left", beeps: 1 },
    { id: "main-right", kind: "audio", label: "Main right", expect: "Two beeps, on the right only.", bus: "main", side: "right", beeps: 2 },
  ];
  steps.push(
    privateClick
      ? { id: "click", kind: "audio", label: "Click", expect: "Three high beeps in your in-ears or headphones, and none from the PA.", bus: "click", side: "both", beeps: 3 }
      : { id: "click", kind: "audio", label: "Click", expect: "Three high beeps. The click shares Main, so the PA plays them too.", bus: "click", side: "both", beeps: 3 },
  );
  for (const card of cards) {
    if (card.profile.id === RHYTHM_PEDAL_ID && rhythm) {
      const press = (cc: number) => [
        [0xb0 + rhythm.channel - 1, cc, 127],
        [0xb0 + rhythm.channel - 1, cc, 0],
      ];
      steps.push({
        id: card.profile.id,
        kind: "midi",
        label: `${card.profile.name} (channel ${rhythm.channel})`,
        expect: "The rhythm starts, then stops after two seconds. Stop the looper first.",
        first: press(rhythm.start),
        then: press(rhythm.stop),
        afterMs: UNDO_MS,
      });
      continue;
    }
    const toggle = rigToggle({ ...card, lines: [], recall: [] }, { assignments });
    if (!toggle) continue;
    const [first, then] = toggle;
    steps.push({
      id: card.profile.id,
      kind: "midi",
      label: `${card.profile.name} (channel ${card.channel})`,
      expect: card.profile.id === "strymon-timeline" ? "The TimeLine engages, then bypasses after two seconds." : "The pedal switches, then switches back.",
      first,
      then,
      afterMs: UNDO_MS,
    });
  }
  return steps;
}

export type LineCheckResult = "heard" | "missing";

export interface LineCheckRecord {
  at: string;
  results: Record<string, LineCheckResult>;
}

/** What to say about the last line check: when it ran and what failed, or that it has not run. */
export function lineCheckSummary(record: LineCheckRecord | null, steps: readonly LineCheckStep[]): string {
  if (!record) return "No line check yet. Run one at soundcheck.";
  const missing = steps.filter((step) => record.results[step.id] === "missing").map((step) => step.label);
  const unmarked = steps.filter((step) => !record.results[step.id]).length;
  const when = new Date(record.at).toLocaleString();
  if (missing.length) return `Line check ${when}: not heard: ${missing.join(", ")}.`;
  if (unmarked) return `Line check ${when}: ${unmarked} step${unmarked === 1 ? "" : "s"} not marked.`;
  return `Line check ${when}: everything heard.`;
}

export const LINE_CHECK_KEY = "vltn.performance.line-check.v1";
/** A line check older than this is from another day's setup, so Verify for show asks for a new one */
export const LINE_CHECK_FRESH_MS = 12 * 60 * 60 * 1000;

export function readLineCheck(storage: Storage | null): LineCheckRecord | null {
  try {
    const saved: unknown = JSON.parse(storage?.getItem(LINE_CHECK_KEY) || "null");
    if (!saved || typeof saved !== "object") return null;
    const { at, results } = saved as Partial<LineCheckRecord>;
    if (typeof at !== "string" || !results || typeof results !== "object") return null;
    const clean: Record<string, LineCheckResult> = {};
    for (const [id, value] of Object.entries(results)) if (value === "heard" || value === "missing") clean[id] = value;
    return { at, results: clean };
  } catch {
    return null;
  }
}

export function saveLineCheck(storage: Storage | null, record: LineCheckRecord): void {
  try {
    storage?.setItem(LINE_CHECK_KEY, JSON.stringify(record));
  } catch {
    // A full or blocked storage loses the record, not the check.
  }
}
