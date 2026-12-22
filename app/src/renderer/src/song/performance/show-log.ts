/*
 * A local show log and the report made from it (spec 223, pure).
 *
 * The log keeps what happened during a show as small, fixed events: a kind, a time in milliseconds since the log started, and at most
 * a song alias, an action id, a count and a time in milliseconds. It never holds a title, a lyric, a path, a port name, a SysEx byte or
 * an error message, so nothing private can reach the report by accident. Songs are named by aliases made from a random salt that stays
 * on this computer, so the same song keeps its alias within one log, and nobody else can turn an alias back into a title.
 *
 * The log is bounded: past `SHOW_LOG_CAPACITY` events the oldest go, and past `SHOW_LOG_RATE` events in one second the rest are
 * counted and written as one gap, so a flood of MIDI faults can neither fill the log nor slow the show. A mark is never dropped.
 */

import { actionLabel, isActionId } from "./actions";

/** The most events the log keeps. */
export const SHOW_LOG_CAPACITY = 2000;
/** The most events the log takes in one second, marks aside. */
export const SHOW_LOG_RATE = 40;

const KINDS = [
  "start",
  "restored",
  "song",
  "play",
  "stop",
  "armed",
  "disarmed",
  "action",
  "mark",
  "main-lost",
  "main-back",
  "slept",
  "audio-stopped",
  "reconnected",
  "midi-late",
  "midi-dropped",
  "midi-fault",
  "midi-resync",
  "gap",
  "save-failed",
] as const;

export type ShowEventKind = (typeof KINDS)[number];

export interface ShowEvent {
  /** Milliseconds since the log started. */
  t: number;
  kind: ShowEventKind;
  /** The song's alias, for a song event. */
  song?: string;
  /** The action's id, for an action event. */
  action?: string;
  /** Whether the action did what it asked. */
  applied?: boolean;
  /** How many: late or dropped commands, or events left out of a gap. */
  count?: number;
  /** The worst lateness, for late commands. */
  ms?: number;
  /** The app build, for a start. */
  build?: string;
}

export interface ShowLogData {
  version: 1;
  /** Random, and only on this computer. It makes the song aliases. */
  salt: string;
  /** When the log started, in milliseconds since 1970. Only used to measure the relative times. */
  started: number;
  events: ShowEvent[];
  /** Events dropped from the start to keep the log within its capacity. */
  trimmed: number;
}

type Fields = Omit<ShowEvent, "t" | "kind">;

const SONG_ALIAS = /^S[0-9a-z]{6}$/;
const BUILD = /^[0-9A-Za-z.()+\- ]{1,40}$/;

function randomSalt(random: () => number): string {
  let salt = "";
  for (let i = 0; i < 16; i++) salt += Math.floor(random() * 36).toString(36);
  return salt;
}

/** FNV-1a, 32 bits: stable, fast and small. The salt is what keeps an alias from being matched to a title elsewhere. */
function fnv1a(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash;
}

export function emptyShowLog(now: number, random: () => number = Math.random): ShowLogData {
  return { version: 1, salt: randomSalt(random), started: now, events: [], trimmed: 0 };
}

const count = (value: unknown): number | undefined => (typeof value === "number" && Number.isInteger(value) && value >= 0 && value < 1e9 ? value : undefined);

/** Keeps only the fields an event of a kind may carry, each in its allowed shape. Anything else is left behind. */
function cleanEvent(raw: unknown): ShowEvent | null {
  if (!raw || typeof raw !== "object") return null;
  const e = raw as Record<string, unknown>;
  if (typeof e.kind !== "string" || !(KINDS as readonly string[]).includes(e.kind)) return null;
  const t = count(e.t);
  if (t === undefined) return null;
  const event: ShowEvent = { t, kind: e.kind as ShowEventKind };
  if (event.kind === "song" && typeof e.song === "string" && SONG_ALIAS.test(e.song)) event.song = e.song;
  if (event.kind === "action") {
    if (!isActionId(e.action)) return null;
    event.action = e.action;
    event.applied = e.applied !== false;
  }
  if (event.kind === "start" && typeof e.build === "string" && BUILD.test(e.build)) event.build = e.build;
  const n = count(e.count);
  if (n !== undefined && ["midi-late", "midi-dropped", "midi-fault", "gap"].includes(event.kind)) event.count = n;
  const ms = count(e.ms);
  if (ms !== undefined && event.kind === "midi-late") event.ms = ms;
  return event;
}

/** Reads a saved log. Anything malformed gives null, and every event is cleaned, so a changed file can't add a field to the report. */
export function parseShowLog(text: string | null): ShowLogData | null {
  if (!text) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (r.version !== 1 || typeof r.salt !== "string" || !/^[0-9a-z]{8,32}$/.test(r.salt) || typeof r.started !== "number" || !Number.isFinite(r.started))
    return null;
  const events = (Array.isArray(r.events) ? r.events : []).map(cleanEvent).filter((e): e is ShowEvent => e !== null).slice(-SHOW_LOG_CAPACITY);
  return { version: 1, salt: r.salt, started: r.started, events, trimmed: count(r.trimmed) ?? 0 };
}

/** A bounded log that takes events and drops what it can't keep, without ever throwing. */
export class ShowLog {
  private windowStart = -Infinity;
  private inWindow = 0;
  private held = 0;

  constructor(readonly data: ShowLogData) {}

  /** The alias for a song: "S" and six characters, the same for the same song in this log. */
  alias(songId: string): string {
    return "S" + fnv1a(this.data.salt + songId).toString(36).padStart(7, "0").slice(-6);
  }

  /** Adds an event. Returns false when it was dropped because too many came at once. */
  record(kind: ShowEventKind, fields: Fields = {}, now: number): boolean {
    const t = Math.max(0, Math.round(now - this.data.started));
    if (kind !== "mark") {
      if (t - this.windowStart >= 1000) {
        this.windowStart = t;
        this.inWindow = 0;
      }
      if (this.inWindow >= SHOW_LOG_RATE) {
        this.held++;
        return false;
      }
      this.inWindow++;
    }
    if (this.held) {
      this.push({ t, kind: "gap", count: this.held });
      this.held = 0;
    }
    const event = cleanEvent({ ...fields, t, kind });
    if (event) this.push(event);
    return true;
  }

  private push(event: ShowEvent): void {
    this.data.events.push(event);
    const over = this.data.events.length - SHOW_LOG_CAPACITY;
    if (over > 0) {
      this.data.events.splice(0, over);
      this.data.trimmed += over;
    }
  }
}

/** The parts of the report the performer can leave out. Transport events and marks are always in. */
export interface ReportFields {
  /** Song aliases, and which time a song came round. */
  songs: boolean;
  /** Remote actions the performer ran. */
  actions: boolean;
  /** Late, dropped and failed MIDI commands. */
  midi: boolean;
  /** Outputs lost and back, sleep, arming. */
  connections: boolean;
}

export const ALL_FIELDS: ReportFields = { songs: true, actions: true, midi: true, connections: true };

const FIELD_OF: Partial<Record<ShowEventKind, keyof ReportFields>> = {
  action: "actions",
  "midi-late": "midi",
  "midi-dropped": "midi",
  "midi-fault": "midi",
  "midi-resync": "midi",
  armed: "connections",
  disarmed: "connections",
  "main-lost": "connections",
  "main-back": "connections",
  slept: "connections",
  "audio-stopped": "connections",
  reconnected: "connections",
};

/** "+1:02:03.4" from the log's start. */
export function relativeTime(ms: number): string {
  const tenths = Math.floor(ms / 100);
  const s = Math.floor(tenths / 10);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = `${String(s % 60).padStart(2, "0")}.${tenths % 10}`;
  return h ? `+${h}:${String(m).padStart(2, "0")}:${sec}` : `+${String(m).padStart(2, "0")}:${sec}`;
}

function span(ms: number): string {
  const min = Math.round(ms / 60_000);
  if (min < 1) return "under a minute";
  if (min < 60) return `${min} min`;
  return `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, "0")} min`;
}

const ordinal = (n: number): string => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th")}`;
const times = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

function describe(e: ShowEvent, fields: ReportFields, occurrence: number): string {
  switch (e.kind) {
    case "start":
      return e.build ? `App started, build ${e.build}` : "App started";
    case "restored":
      return "App started again and the log carried on";
    case "song":
      return fields.songs && e.song ? `Song ${e.song} loaded${occurrence > 1 ? ` (${ordinal(occurrence)} time)` : ""}` : "Song loaded";
    case "play":
      return "Playing";
    case "stop":
      return "Stopped";
    case "armed":
      return "MIDI cues armed";
    case "disarmed":
      return "MIDI cues disarmed";
    case "action":
      return `Action: ${e.action && isActionId(e.action) ? actionLabel(e.action) : "unknown"}${e.applied === false ? ", which did not apply" : ""}`;
    case "mark":
      return "Moment marked";
    case "main-lost":
      return "Main output lost";
    case "main-back":
      return "Main output back";
    case "slept":
      return "The computer slept during the song";
    case "audio-stopped":
      return "The audio stopped during the song";
    case "reconnected":
      return "The cue output came back";
    case "midi-late":
      return `${times(e.count ?? 1, "MIDI command", "MIDI commands")} late${e.ms ? `, the worst by ${e.ms} ms` : ""}`;
    case "midi-dropped":
      return `${times(e.count ?? 1, "late MIDI command", "late MIDI commands")} not sent`;
    case "midi-fault":
      return `${times(e.count ?? 1, "MIDI send", "MIDI sends")} failed`;
    case "midi-resync":
      return "MIDI state sent again";
    case "gap":
      return `${times(e.count ?? 0, "event", "events")} not recorded because too many came at once`;
    case "save-failed":
      return "The log couldn't be saved on this computer, so it was kept in memory";
  }
}

const REDACTIONS: [RegExp, string][] = [
  [/[a-z][a-z0-9+.-]*:\/\/[^\s]+/gi, "[link removed]"],
  [/[\p{L}\p{N}._%+-]+@[\p{L}\p{N}.-]+\.[\p{L}]{2,}/gu, "[email removed]"],
  [/\b(?:[0-9a-f]{2}[:-]){5}[0-9a-f]{2}\b/gi, "[address removed]"],
  [/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, "[address removed]"],
  [/(?:[a-z]:\\|\\\\|~\/|\/(?:users|home|var|tmp|private|volumes|mnt)\/)[^\s]*/gi, "[path removed]"],
  [/\b[A-Za-z0-9_-]{24,}\b/g, "[token removed]"],
];

/**
 * Takes out anything that looks like a link, an email address, a network address, a file path or a token. The report is built only
 * from fixed words and numbers, so this is a second guard, in case a future event ever carries text.
 */
export function redact(text: string): string {
  return REDACTIONS.reduce((out, [pattern, replacement]) => out.replace(pattern, replacement), text);
}

/** The plain-text report, with only the fields asked for. */
export function showReport(data: ShowLogData, fields: ReportFields = ALL_FIELDS): string {
  const kept = data.events.filter((e) => {
    const field = FIELD_OF[e.kind];
    return !field || fields[field];
  });
  const last = data.events.at(-1)?.t ?? 0;
  const left = (Object.keys(ALL_FIELDS) as (keyof ReportFields)[]).filter((f) => !fields[f]);
  const LEFT: Record<keyof ReportFields, string> = { songs: "song aliases", actions: "actions", midi: "MIDI timing", connections: "connections" };
  const marks = data.events.filter((e) => e.kind === "mark").length;
  const lines = [
    "Show report",
    `${times(kept.length, "event", "events")} over ${span(last)}, with ${times(marks, "mark", "marks")}. Times are from when the log started.`,
  ];
  if (fields.songs) lines.push("Songs are shown by aliases that only the computer that made this report can match to titles.");
  if (left.length) lines.push(`Left out: ${left.map((f) => LEFT[f]).join(", ")}.`);
  if (data.trimmed) lines.push(`${times(data.trimmed, "earlier event was", "earlier events were")} dropped to keep the log small.`);
  lines.push("");
  const seen = new Map<string, number>();
  for (const e of kept) {
    let occurrence = 0;
    if (e.kind === "song" && e.song) {
      occurrence = (seen.get(e.song) ?? 0) + 1;
      seen.set(e.song, occurrence);
    }
    lines.push(`${relativeTime(e.t)}  ${describe(e, fields, occurrence)}`);
  }
  return redact(lines.join("\n")) + "\n";
}

