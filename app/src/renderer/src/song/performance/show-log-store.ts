/*
 * The show log that runs while the app is open (spec 223): what records into it, and where it is kept.
 *
 * Recording only adds a small object to an array. The log is written to this computer's storage at most every couple of seconds, on a
 * timer and when the window closes, never from the timing path. A write that fails (a full disk, storage turned off) keeps the log in
 * memory and notes it once. Nothing here sends the log anywhere: the performer saves the report themselves, after seeing it.
 */

import { create } from "zustand";
import type { StoreApi } from "zustand";
import { showToast } from "@/app/notify";
import { useMidiDiagnostics } from "./midi-diagnostics";
import { emptyShowLog, parseShowLog, ShowLog, type ShowEventKind, type ShowEvent } from "./show-log";
import type { Hint } from "./actions";
import type { SessionState } from "./session-core";

export const SHOW_LOG_KEY = "vltn.showLog.v1";
/** How long the log waits after an event before it is written. */
export const SAVE_DELAY_MS = 2000;
/** How long late and dropped MIDI commands are gathered into one event. */
export const MIDI_GATHER_MS = 1000;

interface ShowLogView {
  /** Bumped on every change, so the report's preview can follow the log. */
  version: number;
  events: number;
  marks: number;
  /** The last write to this computer's storage failed. */
  saveFailed: boolean;
}

export const useShowLog = create<ShowLogView>(() => ({ version: 0, events: 0, marks: 0, saveFailed: false }));

let log: ShowLog | null = null;
let saveTimer: ReturnType<typeof setTimeout> | undefined;

function storage(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

function current(): ShowLog {
  if (!log) log = new ShowLog(emptyShowLog(Date.now()));
  return log;
}

function publish(): void {
  const events = current().data.events;
  useShowLog.setState((s) => ({ version: s.version + 1, events: events.length, marks: events.filter((e) => e.kind === "mark").length }));
}

/** Writes the log now. A failure keeps it in memory and is noted in the log once, until a write works again. */
export function saveShowLog(): void {
  clearTimeout(saveTimer);
  saveTimer = undefined;
  const target = storage();
  try {
    if (!target) throw new Error("no storage");
    target.setItem(SHOW_LOG_KEY, JSON.stringify(current().data));
    if (useShowLog.getState().saveFailed) useShowLog.setState({ saveFailed: false });
  } catch {
    if (!useShowLog.getState().saveFailed) {
      useShowLog.setState({ saveFailed: true });
      current().record("save-failed", {}, Date.now());
      publish();
    }
  }
}

function scheduleSave(): void {
  if (saveTimer === undefined) saveTimer = setTimeout(saveShowLog, SAVE_DELAY_MS);
}

/** Adds an event to the show log. Cheap enough to call from anywhere: it never writes to storage itself. */
export function recordShow(kind: ShowEventKind, fields: Omit<ShowEvent, "t" | "kind"> = {}): void {
  if (current().record(kind, fields, Date.now())) publish();
  scheduleSave();
}

/** The alias a song has in this log. */
export const showAlias = (songId: string): string => current().alias(songId);

/** Notes that a song was loaded, by its alias only. */
export const recordShowSong = (songId: string | undefined): void => {
  if (songId) recordShow("song", { song: showAlias(songId) });
};

/** Notes a remote action and whether it applied. A mark notes itself. */
export function recordShowAction(action: string, hint: Hint): void {
  if (action !== "show.mark") recordShow("action", { action, applied: !hint });
}

/** The "Mark that moment" action: a harmless note in the log, for finding the moment in the report after the show. */
export function markShowMoment(): Hint {
  recordShow("mark");
  showToast({ tone: "info", title: "Moment marked", body: "It is in the show report, under the MIDI check of a song." });
}

/** The log as it stands, for the report. */
export const showLogData = () => current().data;

/** Starts a new, empty log. The old one is gone from this computer. */
export function clearShowLog(): void {
  log = new ShowLog(emptyShowLog(Date.now()));
  saveShowLog();
  publish();
}

type Transitions = Pick<SessionState, "playing" | "armedOutput" | "mainLost" | "slept" | "reconnected">;

/**
 * Notes a performance session's transport and connection changes. Returns the function that stops it. A song that joined the one before
 * without a gap is already playing when its session starts, so that counts as its Play.
 */
export function observeShowSession(store: Pick<StoreApi<Transitions>, "subscribe" | "getState">): () => void {
  if (store.getState().playing) recordShow("play");
  return store.subscribe((s, p) => {
    if (s.playing !== p.playing) recordShow(s.playing ? "play" : "stop");
    if (!!s.armedOutput !== !!p.armedOutput) recordShow(s.armedOutput ? "armed" : "disarmed");
    if (s.mainLost !== p.mainLost) recordShow(s.mainLost ? "main-lost" : "main-back");
    if (s.slept && !p.slept) recordShow(s.slept.cause === "audio" ? "audio-stopped" : "slept");
    if (s.reconnected && !p.reconnected) recordShow("reconnected");
  });
}

let watching: (() => void) | null = null;

/**
 * Opens the log kept on this computer, or starts one, and notes the start with the build. A log left from a crash carries on, so the
 * moments before it are still there. MIDI trouble is gathered for a second into one event, so a run of late commands is one line.
 */
export function watchShowLog(build?: string): () => void {
  if (watching) return watching;
  const saved = parseShowLog(storage()?.getItem(SHOW_LOG_KEY) ?? null);
  log = new ShowLog(saved ?? emptyShowLog(Date.now()));
  if (saved) recordShow("restored");
  recordShow("start", build ? { build } : {});

  let late = 0;
  let worst = 0;
  let dropped = 0;
  let faults = 0;
  let gather: ReturnType<typeof setTimeout> | undefined;
  const flush = () => {
    gather = undefined;
    if (late) recordShow("midi-late", worst ? { count: late, ms: Math.round(worst) } : { count: late });
    if (dropped) recordShow("midi-dropped", { count: dropped });
    if (faults) recordShow("midi-fault", { count: faults });
    late = worst = dropped = faults = 0;
  };
  const stopMidi = useMidiDiagnostics.subscribe((s, p) => {
    if (s.late > p.late) {
      late += s.late - p.late;
      const newest = s.recent[0]?.lateMs ?? 0;
      if (newest > 5) worst = Math.max(worst, newest);
    }
    if (s.dropped > p.dropped) dropped += s.dropped - p.dropped;
    if (s.failures > p.failures) faults += s.failures - p.failures;
    if (s.resyncs > p.resyncs) recordShow("midi-resync");
    if ((late || dropped || faults) && gather === undefined) gather = setTimeout(flush, MIDI_GATHER_MS);
  });
  const onHide = () => saveShowLog();
  globalThis.addEventListener?.("pagehide", onHide);
  watching = () => {
    stopMidi();
    clearTimeout(gather);
    flush();
    globalThis.removeEventListener?.("pagehide", onHide);
    saveShowLog();
    watching = null;
  };
  return watching;
}

/** For tests: forgets the log in memory and any pending write. */
export function resetShowLogForTests(): void {
  watching?.();
  clearTimeout(saveTimer);
  saveTimer = undefined;
  log = null;
  useShowLog.setState({ version: 0, events: 0, marks: 0, saveFailed: false });
}
