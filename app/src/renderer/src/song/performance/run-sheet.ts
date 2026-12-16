/*
 * The release run sheet (spec 218, pure): one answer for "did this set run on this build", made from the show log (spec 223).
 *
 * A run is what the log holds since the app last started, so a restart during the run starts it again rather than hiding a gap. Each
 * song load opens an entry; the entry lists whether the song played and stopped, and every fault the log saw while it was loaded. The
 * performer says what the run used (the simulator, real audio, or real audio and the pedal) and marks each entry clean or not after
 * listening. Evidence that is missing can never pass: an unrun song, an unmarked entry, a trimmed log or events lost in a flood make the
 * run incomplete, and a fault or a problem the performer heard makes it fail.
 */

import { actionLabel, isActionId } from "./actions";
import { redact, relativeTime, type ShowEvent, type ShowLogData } from "./show-log";

export type RunEvidence = "simulator" | "audio" | "pedal";
export type RunObservation = "clean" | "problem";

export const EVIDENCE_LABEL: Record<RunEvidence, string> = {
  simulator: "Simulated: no audio interface or pedal",
  audio: "Real audio, no pedal",
  pedal: "Real audio and the real pedal",
};

export interface RunEntry {
  /** 1 for the first song of the run. */
  index: number;
  song?: string;
  /** When the song loaded, in ms since the log started. */
  at: number;
  played: boolean;
  stopped: boolean;
  faults: string[];
  /** Late but sent MIDI commands: worth reading, not a failure. */
  late: number;
}

export interface RunSheetInput {
  evidence: RunEvidence | null;
  expectedSongs: number;
  /** By entry index. */
  observations: Partial<Record<number, RunObservation>>;
  platform: string;
}

export interface RunVerdict {
  result: "pass" | "fail" | "incomplete";
  reasons: string[];
}

const FAULT: Partial<Record<ShowEvent["kind"], (e: ShowEvent) => string>> = {
  "main-lost": () => "Main output lost",
  slept: () => "the computer slept",
  "audio-stopped": () => "the audio stopped",
  "midi-dropped": (e) => `${e.count ?? 1} late MIDI ${(e.count ?? 1) === 1 ? "command" : "commands"} not sent`,
  "midi-fault": (e) => `${e.count ?? 1} MIDI ${(e.count ?? 1) === 1 ? "send" : "sends"} failed`,
  gap: (e) => `${e.count ?? 0} events not recorded`,
  "save-failed": () => "the log couldn't be saved",
  action: (e) => (e.applied === false ? `${e.action && isActionId(e.action) ? actionLabel(e.action) : "an action"} did not apply` : ""),
};

/** The events of the run: everything after the app last started. */
export function runEvents(data: ShowLogData): ShowEvent[] {
  let from = 0;
  data.events.forEach((e, i) => {
    if (e.kind === "start") from = i + 1;
  });
  return data.events.slice(from);
}

export function runEntries(data: ShowLogData): RunEntry[] {
  const entries: RunEntry[] = [];
  for (const e of runEvents(data)) {
    if (e.kind === "song") {
      entries.push({ index: entries.length + 1, song: e.song, at: e.t, played: false, stopped: false, faults: [], late: 0 });
      continue;
    }
    const entry = entries.at(-1);
    if (!entry) continue;
    if (e.kind === "play") entry.played = true;
    else if (e.kind === "stop" && entry.played) entry.stopped = true;
    else if (e.kind === "midi-late") entry.late += e.count ?? 1;
    else {
      const fault = FAULT[e.kind]?.(e);
      if (fault) entry.faults.push(fault);
    }
  }
  return entries;
}

/** Whether the run passed. Anything that is not shown to be clean keeps it from passing. */
export function runVerdict(data: ShowLogData, input: RunSheetInput): RunVerdict {
  const entries = runEntries(data);
  const fail: string[] = [];
  const missing: string[] = [];
  if (!input.evidence) missing.push("Say what the run used: the simulator, real audio, or real audio and the pedal.");
  if (entries.length < input.expectedSongs) missing.push(`${entries.length} of ${input.expectedSongs} songs loaded since the app started.`);
  if (data.trimmed > 0 && runEvents(data).length === data.events.length) missing.push("The log dropped its earliest events, so the start of the run may be missing.");
  for (const entry of entries) {
    const name = `Song ${entry.index}${entry.song ? ` (${entry.song})` : ""}`;
    if (!entry.played) missing.push(`${name} never played.`);
    else if (!entry.stopped) missing.push(`${name} has not stopped yet.`);
    const lost = entry.faults.filter((f) => f.endsWith("not recorded") || f === "the log couldn't be saved");
    if (lost.length) missing.push(`${name}: ${lost.join(", ")}.`);
    const faults = entry.faults.filter((f) => !lost.includes(f));
    if (faults.length) fail.push(`${name}: ${faults.join(", ")}.`);
    const seen = input.observations[entry.index];
    if (seen === "problem") fail.push(`${name}: you heard a problem.`);
    else if (!seen) missing.push(`${name} is not marked clean or not after listening.`);
  }
  if (fail.length) return { result: "fail", reasons: [...fail, ...missing] };
  if (missing.length) return { result: "incomplete", reasons: missing };
  return { result: "pass", reasons: [] };
}

const RESULT_TEXT: Record<RunVerdict["result"], string> = { pass: "PASS", fail: "FAIL", incomplete: "INCOMPLETE" };

/** The plain-text run sheet, built only from fixed words, counts and aliases. */
export function runSheet(data: ShowLogData, input: RunSheetInput): string {
  const entries = runEntries(data);
  const verdict = runVerdict(data, input);
  const build = data.events.filter((e) => e.kind === "start").at(-1)?.build ?? "unknown";
  const lines = [
    "Release run sheet",
    `Result: ${RESULT_TEXT[verdict.result]}`,
    `Build: ${build}`,
    `Platform: ${input.platform}`,
    `Evidence: ${input.evidence ? EVIDENCE_LABEL[input.evidence] : "not given"}`,
    `Songs: ${entries.length} of ${input.expectedSongs} expected`,
  ];
  if (verdict.result === "pass" && input.evidence !== "pedal")
    lines.push("This pass does not stand for the real pedal: run the set again with it before a release that changes MIDI.");
  if (verdict.reasons.length) lines.push("", "Why:", ...verdict.reasons.map((r) => `  - ${r}`));
  lines.push("", "Entries:");
  for (const entry of entries) {
    const seen = input.observations[entry.index];
    const state = !entry.played ? "not played" : entry.stopped ? "played and stopped" : "still playing";
    const extra = [...entry.faults, ...(entry.late ? [`${entry.late} MIDI late but sent`] : [])];
    lines.push(
      `  ${entry.index}. ${relativeTime(entry.at)}  ${entry.song ?? "song"}: ${state}; ${seen === "clean" ? "heard clean" : seen === "problem" ? "problem heard" : "not marked"}${
        extra.length ? `; ${extra.join(", ")}` : ""
      }`,
    );
  }
  if (!entries.length) lines.push("  No songs loaded since the app started.");
  return redact(lines.join("\n")) + "\n";
}

/** What the performer has chosen on the sheet so far, kept so leaving the show report does not lose it. */
export interface RunDraft {
  evidence: RunEvidence | null;
  expectedSongs: number;
  observations: Partial<Record<number, RunObservation>>;
}

const DRAFT_KEY = "vltn.run-sheet-draft.v1";
const EVIDENCE_KINDS: readonly RunEvidence[] = ["simulator", "audio", "pedal"];

/** Names the run the sheet is about: the log, and the last start in it. A new start is a new run, with an empty sheet. */
export function runKey(data: ShowLogData): string {
  let start: number | null = null;
  for (const e of data.events) if (e.kind === "start") start = e.t;
  return `${data.started}:${start ?? "none"}`;
}

/** The saved draft for this run, or null when none was saved or it was for another run. */
export function loadRunDraft(key: string): RunDraft | null {
  try {
    const raw = JSON.parse(globalThis.localStorage?.getItem(DRAFT_KEY) ?? "null") as Record<string, unknown> | null;
    if (!raw || typeof raw !== "object" || raw.key !== key) return null;
    const evidence = EVIDENCE_KINDS.includes(raw.evidence as RunEvidence) ? (raw.evidence as RunEvidence) : null;
    const expected = typeof raw.expectedSongs === "number" && Number.isSafeInteger(raw.expectedSongs) && raw.expectedSongs >= 1 && raw.expectedSongs <= 40 ? raw.expectedSongs : 6;
    const observations: Partial<Record<number, RunObservation>> = {};
    if (raw.observations && typeof raw.observations === "object") {
      for (const [index, value] of Object.entries(raw.observations as Record<string, unknown>)) {
        const n = Number(index);
        if (Number.isSafeInteger(n) && n >= 1 && (value === "clean" || value === "problem")) observations[n] = value;
      }
    }
    return { evidence, expectedSongs: expected, observations };
  } catch {
    return null;
  }
}

/** Keeps the draft for this run, replacing any older run's. A full or blocked store only loses the draft. */
export function saveRunDraft(key: string, draft: RunDraft): void {
  try {
    globalThis.localStorage?.setItem(DRAFT_KEY, JSON.stringify({ key, ...draft }));
  } catch {
    // The sheet still works; it is only not kept.
  }
}
