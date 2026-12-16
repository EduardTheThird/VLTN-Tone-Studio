import { separateClickPair, type BusName, type OutputConfig } from "@/song/audio/outputs";
import type { RigCard } from "./my-rig";
import { rigToggle } from "./my-rig";
import { RHYTHM_PEDAL_ID, type RhythmControls } from "./rhythm-automation";

/*
 * The line check (pure plan): one pass over every output and pedal before a show, so a missing cable or a wrong channel is found at
 * soundcheck and not in the first song. Audio steps play numbered beeps on one output each (one on Main left, two on Main right, three
 * on the click), which can be named at the desk or in the headphones without looking at the screen. MIDI steps send a short,
 * reversible message to one pedal and undo it: the TimeLine engages then bypasses, the SY-200 switches twice, the RC-10R starts its
 * rhythm and stops it. The performer marks each step heard or not; the app cannot hear the room, and only the GP-180 answers on MIDI.
 * A private click gets two questions, because hearing it in the ears says nothing about the PA: "Click" passes when it is heard, and
 * "Click on the PA" passes only when neither Main output plays it. A step left blank is unchecked, never a pass.
 */

export type LineCheckStep =
  | { id: string; kind: "audio"; label: string; expect: string; bus: BusName; side: "left" | "right" | "both"; beeps: number; passWhen?: "heard" | "silent" }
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
  if (privateClick)
    steps.push({
      id: CLICK_ISOLATION_STEP,
      kind: "audio",
      label: "Click on the PA",
      expect: "Play the three beeps again and watch both Main meters or listen to the PA at a low level. Mark PA silent only if neither Main plays them.",
      bus: "click",
      side: "both",
      beeps: 3,
      passWhen: "silent",
    });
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

/** The step that proves the click stays out of the PA. It passes when the performer marks it "missing" (shown as "PA silent"). */
export const CLICK_ISOLATION_STEP = "click-mains";

export type LineCheckResult = "heard" | "missing";

/** Whether a marked result is a fault. Unmarked is not a fault but not a pass either. */
export function lineCheckFault(id: string, result: LineCheckResult | undefined): boolean {
  if (!result) return false;
  return id === CLICK_ISOLATION_STEP ? result === "heard" : result === "missing";
}

/** What a show check needs from the last line check: any fault, the click heard on the PA, and the click proven absent from the PA. */
export function lineCheckState(record: LineCheckRecord | null): { faults: boolean; clickOnPa: boolean; clickIsolated: boolean } {
  const results = record?.results ?? {};
  return {
    faults: Object.entries(results).some(([id, result]) => lineCheckFault(id, result)),
    clickOnPa: results[CLICK_ISOLATION_STEP] === "heard",
    clickIsolated: results[CLICK_ISOLATION_STEP] === "missing",
  };
}

export interface LineCheckRecord {
  at: string;
  results: Record<string, LineCheckResult>;
  /** The output setup the check was run on (spec 209). Older records have none. */
  route?: LineCheckRoute;
}

/** The output setup a line check proves: the Main device and pair, and where the click goes. */
export interface LineCheckRoute {
  /** Compared to tell one setup from another */
  key: string;
  /** For the performer, e.g. "Main: Onyx8 1/2, click: Onyx8 3/4" */
  text: string;
}

const pairText = ([left, right]: [number, number]) => `${left + 1}/${right + 1}`;

/**
 * The output setup of `config`, by device label (a device's ID can change between sessions, its name rarely does) and channel pairs.
 * A line check proves only the setup it ran on: moving the click to another pair or device, or Main to another interface, needs a new one.
 */
export function lineCheckRoute(config: OutputConfig): LineCheckRoute {
  const main = config.label.trim() || (config.deviceId ? "the saved device" : "System default");
  const mainPair = pairText(config.buses.main.channels);
  const clickPair = pairText(config.buses.click.channels);
  const clickDevice = config.clickDevice ? config.clickDevice.label.trim() || "its own device" : null;
  const click = clickDevice ? `${clickDevice} ${clickPair}` : separateClickPair(config) ? `${main} ${clickPair}` : "shared with Main";
  return {
    key: JSON.stringify([config.label.trim() || config.deviceId, config.buses.main.channels, clickDevice, config.buses.click.channels]),
    text: `Main: ${main} ${mainPair}, click: ${click}`,
  };
}

/** Whether the record was run on another output setup than `route`. A record from before routes were kept counts as unknown, not other. */
export function lineCheckOtherRoute(record: LineCheckRecord | null, route: LineCheckRoute | undefined): boolean {
  return !!record?.route && !!route && record.route.key !== route.key;
}

/** What to say about the last line check: when it ran and what failed, or that it has not run. */
export function lineCheckSummary(record: LineCheckRecord | null, steps: readonly LineCheckStep[]): string {
  if (!record) return "No line check yet. Run one at soundcheck.";
  const missing = steps.filter((step) => step.id !== CLICK_ISOLATION_STEP && lineCheckFault(step.id, record.results[step.id])).map((step) => step.label);
  const leaked = lineCheckFault(CLICK_ISOLATION_STEP, record.results[CLICK_ISOLATION_STEP]);
  const unmarked = steps.filter((step) => !record.results[step.id]).length;
  const when = new Date(record.at).toLocaleString();
  if (leaked) return `Line check ${when}: the click reached the PA.${missing.length ? ` Not heard: ${missing.join(", ")}.` : ""}`;
  if (missing.length) return `Line check ${when}: not heard: ${missing.join(", ")}.`;
  if (unmarked) return `Line check ${when}: ${unmarked} step${unmarked === 1 ? "" : "s"} not marked.`;
  return `Line check ${when}: everything checked.`;
}

export const LINE_CHECK_KEY = "vltn.performance.line-check.v1";
/** A line check older than this is from another day's setup, so Verify for show asks for a new one */
export const LINE_CHECK_FRESH_MS = 12 * 60 * 60 * 1000;

/**
 * What Verify for show says about the last line check. A private click (its own device or pair) is only private once the performer
 * marked the PA silent for it: the desk decides where a return goes, not the app. The click heard on the PA is an error.
 */
export function lineCheckShowIssues(
  record: LineCheckRecord | null,
  now: number,
  privateClick: boolean,
  /** The output setup now. With it, a check run on another setup proves nothing for this one (spec 209). */
  route?: LineCheckRoute,
): { errors: string[]; warnings: string[] } {
  const errors: string[] = [];
  const warnings: string[] = [];
  const state = lineCheckState(record);
  if (!record || now - Date.parse(record.at) > LINE_CHECK_FRESH_MS) warnings.push("No line check in the last 12 hours. Run it from My rig at soundcheck.");
  else if (lineCheckOtherRoute(record, route))
    warnings.push(`The last line check was for other outputs (${record.route!.text}). The outputs are now ${route!.text}, so run it again in My rig.`);
  else if (privateClick && route && !record.route && !state.clickOnPa)
    warnings.push("The last line check doesn't say which outputs it tested, so the click is not confirmed absent from both Main outputs. Run it again in My rig.");
  else if (state.clickOnPa) errors.push("The last line check heard the click on the PA. Fix the desk so the click strip stays out of the main mix, then run it again.");
  else if (state.faults) warnings.push("The last line check had steps you did not hear. Fix them and run it again.");
  else if (privateClick && !state.clickIsolated) warnings.push("The line check has not confirmed that the click is absent from both Main outputs. Run Click on the PA in My rig.");
  return { errors, warnings };
}

export function readLineCheck(storage: Storage | null): LineCheckRecord | null {
  try {
    const saved: unknown = JSON.parse(storage?.getItem(LINE_CHECK_KEY) || "null");
    if (!saved || typeof saved !== "object") return null;
    const { at, results, route } = saved as Partial<LineCheckRecord>;
    if (typeof at !== "string" || !results || typeof results !== "object") return null;
    const clean: Record<string, LineCheckResult> = {};
    for (const [id, value] of Object.entries(results)) if (value === "heard" || value === "missing") clean[id] = value;
    const keptRoute = route && typeof route.key === "string" && typeof route.text === "string" && route.key.length <= 2000 && route.text.length <= 400
      ? { key: route.key, text: route.text } : undefined;
    return keptRoute ? { at, results: clean, route: keptRoute } : { at, results: clean };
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
