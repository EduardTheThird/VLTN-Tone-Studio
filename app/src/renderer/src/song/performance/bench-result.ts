// Spec 222: bring bench results back from RC-10R Workbench. A replay saved on the bench exports `rc10r-bench-result-v1`: each replayed
// cue's time, bytes and result (pass, fail or not observed), the replay settings, the transport and the firmware as recorded, and two
// SHA-256 digests. The app imports it beside the cue sheet export and checks it against the song's cues as they are now, so a test of an
// older version of the song says "Test no longer matches" rather than vouching for cues nobody tried. A result is evidence for that bench
// setup only: importing one never sends MIDI, never turns on Send cues and never changes the song.

import { create } from "zustand";
import type { CueSheet } from "./cue-sheet";

export const BENCH_RESULT_FORMAT = "rc10r-bench-result-v1";
/** The largest result file the app opens */
export const MAX_BENCH_RESULT_BYTES = 1024 * 1024;
/** Results kept per song. The oldest goes first. */
export const MAX_BENCH_RESULTS = 20;
const MAX_EVENTS = 5000;
const STORAGE_KEY = "vltn.bench-results.v1";
const TRANSPORTS = ["USB MIDI", "TRS MIDI", "Other"] as const;
const RESULTS = ["pass", "fail", "not observed"] as const;
const DETAILS = ["late", "missed", "wrong", "not sent"] as const;

export type BenchEventResult = (typeof RESULTS)[number];

export interface BenchEvent {
  atSec: number;
  bytes: number[];
  result: BenchEventResult;
  /** Why a cue failed (late, missed, wrong), or "not sent" when the replay stopped before it */
  detail: (typeof DETAILS)[number] | null;
}

export interface BenchTest {
  filter: { device: string } | { channel: number };
  offsetBars: number;
  speed: number;
  clock: boolean;
  sendStart: boolean;
  allowPhraseRecall: boolean;
}

export interface BenchResult {
  song: string;
  name: string;
  recordedAt: string;
  transport: (typeof TRANSPORTS)[number];
  sync: string;
  firmware: string;
  output: string;
  controlChannel: number | null;
  test: BenchTest;
  tempo: { bpm: number; beatsPerBar: number; firstBeatSec: number };
  covered: { fromSec: number; toSec: number };
  cueDigest: string;
  settingsDigest: string;
  events: BenchEvent[];
}

const fail = (message: string): never => {
  throw new Error(message);
};
const text = (value: unknown, limit: number): value is string => typeof value === "string" && value.length <= limit;
const finite = (value: unknown, min: number, max: number): value is number =>
  typeof value === "number" && Number.isFinite(value) && value >= min && value <= max;
const channel = (value: unknown): value is number => Number.isInteger(value) && (value as number) >= 1 && (value as number) <= 16;
const isBytes = (value: unknown): value is number[] =>
  Array.isArray(value) && value.length >= 1 && value.length <= 512 && value.every((b) => Number.isInteger(b) && b >= 0 && b <= 255);

/**
 * A clean copy of a result's fields, checked against the format's limits, without the digest check. Throws with a message naming the
 * first problem. Fields the format does not define are dropped.
 */
export function checkBenchResult(raw: unknown): BenchResult {
  const value = (raw ?? {}) as Record<string, unknown>;
  if (value.format !== BENCH_RESULT_FORMAT) fail(`Choose a bench result exported by RC-10R Workbench (${BENCH_RESULT_FORMAT}).`);
  if (!text(value.song, 200) || !value.song.trim()) fail("The bench result needs a song title of up to 200 characters.");
  if (!text(value.name, 80)) fail("The bench result's session name is too long.");
  if (!text(value.recordedAt, 40) || !Number.isFinite(Date.parse(value.recordedAt))) fail("The bench result needs the date of the test.");
  if (!TRANSPORTS.includes(value.transport as BenchResult["transport"])) fail("The bench result's transport must be USB MIDI, TRS MIDI or Other.");
  if (!text(value.sync, 20) || !text(value.firmware, 40) || !text(value.output, 120)) fail("The bench result's setup details are not valid.");
  if (value.controlChannel !== null && !channel(value.controlChannel)) fail("The bench result's control channel must be 1–16.");
  const test = (value.test ?? {}) as Record<string, unknown>;
  const filter = (test.filter ?? {}) as Record<string, unknown>;
  const byChannel = channel(filter.channel);
  const byDevice = text(filter.device, 40) && !!filter.device.trim();
  if (byChannel === byDevice || !Number.isInteger(test.offsetBars) || (test.offsetBars as number) < 0 || !finite(test.speed, 0.5, 1) ||
      typeof test.clock !== "boolean" || typeof test.sendStart !== "boolean" || typeof test.allowPhraseRecall !== "boolean") {
    fail("The bench result's replay settings are not valid.");
  }
  const tempo = (value.tempo ?? {}) as Record<string, unknown>;
  if (!finite(tempo.bpm, 20, 400) || !Number.isInteger(tempo.beatsPerBar) || (tempo.beatsPerBar as number) < 1 ||
      (tempo.beatsPerBar as number) > 16 || !finite(tempo.firstBeatSec, 0, 6 * 3600)) {
    fail("The bench result's tempo is not valid.");
  }
  const covered = (value.covered ?? {}) as Record<string, unknown>;
  if (!finite(covered.fromSec, 0, 6 * 3600) || !finite(covered.toSec, 0, 6 * 3600) || covered.toSec < covered.fromSec) {
    fail("The bench result's covered range is not valid.");
  }
  if (!/^[0-9a-f]{64}$/.test(String(value.cueDigest)) || !/^[0-9a-f]{64}$/.test(String(value.settingsDigest))) {
    fail("The bench result has no valid digests.");
  }
  if (!Array.isArray(value.events) || value.events.length > MAX_EVENTS) fail(`A bench result holds up to ${MAX_EVENTS} cues.`);
  const events = (value.events as unknown[]).map((item, index) => {
    const event = (item ?? {}) as Record<string, unknown>;
    if (!finite(event.atSec, 0, 6 * 3600) || !isBytes(event.bytes) || !RESULTS.includes(event.result as BenchEventResult) ||
        !(event.detail === null || DETAILS.includes(event.detail as (typeof DETAILS)[number]))) {
      fail(`Cue ${index + 1} of the bench result is not valid.`);
    }
    return { atSec: event.atSec as number, bytes: [...(event.bytes as number[])], result: event.result as BenchEventResult,
      detail: event.detail as BenchEvent["detail"] };
  });
  return {
    song: (value.song as string).trim(), name: (value.name as string).trim(), recordedAt: new Date(value.recordedAt as string).toISOString(),
    transport: value.transport as BenchResult["transport"], sync: value.sync as string, firmware: (value.firmware as string).trim(),
    output: value.output as string, controlChannel: value.controlChannel as number | null,
    test: {
      filter: byChannel ? { channel: filter.channel as number } : { device: (filter.device as string).trim() },
      offsetBars: test.offsetBars as number, speed: test.speed as number, clock: test.clock as boolean, sendStart: test.sendStart as boolean,
      allowPhraseRecall: test.allowPhraseRecall as boolean,
    },
    tempo: { bpm: tempo.bpm as number, beatsPerBar: tempo.beatsPerBar as number, firstBeatSec: tempo.firstBeatSec as number },
    covered: { fromSec: covered.fromSec as number, toSec: covered.toSec as number },
    cueDigest: value.cueDigest as string, settingsDigest: value.settingsDigest as string, events,
  };
}

async function sha256Hex(textValue: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(textValue));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** The Workbench's cue digest: the tempo and each covered cue's time and bytes, in order. */
export function cueDigestOf(result: Pick<BenchResult, "tempo" | "events">): Promise<string> {
  const { bpm, beatsPerBar, firstBeatSec } = result.tempo;
  return sha256Hex(JSON.stringify({ bpm, beatsPerBar, firstBeatSec, events: result.events.map(({ atSec, bytes }) => [atSec, bytes]) }));
}

/** The Workbench's settings digest: what changes which cues are sent, from where, how fast and with clock. */
export function settingsDigestOf(test: BenchTest): Promise<string> {
  const filter = test.filter as { device?: string; channel?: number };
  return sha256Hex(JSON.stringify([filter.channel ?? null, filter.device ?? null, test.offsetBars, test.speed, test.clock, test.sendStart,
    test.allowPhraseRecall]));
}

/** Opens a result file's text. A file whose digests do not match its contents was edited after export and is refused. */
export async function parseBenchResult(textValue: string): Promise<BenchResult> {
  if (textValue.length > MAX_BENCH_RESULT_BYTES) fail("Bench results must be 1 MB or smaller.");
  let raw: unknown;
  try {
    raw = JSON.parse(textValue);
  } catch {
    fail(`Choose a ${BENCH_RESULT_FORMAT} JSON file.`);
  }
  const result = checkBenchResult(raw);
  if ((await cueDigestOf(result)) !== result.cueDigest || (await settingsDigestOf(result.test)) !== result.settingsDigest) {
    fail("This bench result was changed after it was exported, so it can't be checked against the song.");
  }
  return result;
}

/** Two results of the same cues, settings, transport and output are the same test; the newer one replaces the older. */
export const benchResultId = (result: BenchResult) => `${result.cueDigest}:${result.settingsDigest}:${result.transport}:${result.output}`;

const sameDevice = (a: string | null, b: string) => a !== null && a.trim().toLowerCase() === b.trim().toLowerCase();
const cueKey = (atSec: number, bytes: readonly number[]) => `${atSec.toFixed(6)}|${bytes.join(",")}`;

export type BenchMatch = { matches: true } | { matches: false; reason: string };

/**
 * The result against the song's cue sheet as it is now: the same tempo, and exactly the cues the bench would replay with the same
 * settings (the same device or channel, from the same start, with phrase recall held back the same way). Anything else is a test of
 * other cues.
 */
export function matchBenchResult(result: BenchResult, sheet: Pick<CueSheet, "bpm" | "beatsPerBar" | "firstBeatSec" | "messages">): BenchMatch {
  const close = (a: number, b: number) => Math.abs(a - b) < 1e-6;
  if (!close(sheet.bpm, result.tempo.bpm) || sheet.beatsPerBar !== result.tempo.beatsPerBar || !close(sheet.firstBeatSec, result.tempo.firstBeatSec)) {
    return { matches: false, reason: "the song's tempo or first beat changed since the test" };
  }
  const filter = result.test.filter as { device?: string; channel?: number };
  const planned = sheet.messages.filter(({ atSec, bytes, device }) => {
    const ch = bytes[0] >= 0x80 && bytes[0] <= 0xef ? (bytes[0] & 0x0f) + 1 : null;
    if (filter.channel !== undefined ? ch !== filter.channel : !sameDevice(device, filter.device!)) return false;
    if (atSec < result.covered.fromSec - 1e-6) return false;
    return !((bytes[0] & 0xf0) === 0xc0 && ch === result.controlChannel && !result.test.allowPhraseRecall);
  });
  const left = new Map<string, number>();
  for (const { atSec, bytes } of result.events) left.set(cueKey(atSec, bytes), (left.get(cueKey(atSec, bytes)) ?? 0) + 1);
  let added = 0;
  for (const { atSec, bytes } of planned) {
    const key = cueKey(atSec, bytes);
    const count = left.get(key) ?? 0;
    if (count) left.set(key, count - 1);
    else added++;
  }
  const removed = [...left.values()].reduce((sum, n) => sum + n, 0);
  if (!added && !removed) return { matches: true };
  const parts = [];
  if (removed) parts.push(`${removed} tested ${removed === 1 ? "cue is" : "cues are"} no longer in the song`);
  if (added) parts.push(`${added} ${added === 1 ? "cue is" : "cues are"} new or changed since the test`);
  return { matches: false, reason: parts.join(" and ") };
}

export function resultCounts(result: BenchResult): { pass: number; fail: number; notObserved: number } {
  const count = (name: BenchEventResult) => result.events.filter((event) => event.result === name).length;
  return { pass: count("pass"), fail: count("fail"), notObserved: count("not observed") };
}

/** "16 Dec 2026" */
export const testDate = (result: BenchResult) =>
  new Date(result.recordedAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/** "RC-10R cues" or "channel 2", the part of the song the bench replayed */
export const testTarget = (result: BenchResult) => {
  const filter = result.test.filter as { device?: string; channel?: number };
  return filter.channel !== undefined ? `channel ${filter.channel}` : `${filter.device} cues`;
};

/** The counts in words, e.g. "2 of 3 cues passed, 1 failed". */
export function countsText(result: BenchResult): string {
  const { pass, fail: failed, notObserved } = resultCounts(result);
  const total = result.events.length;
  if (!total) return "no cues replayed";
  if (pass === total) return total === 1 ? "the cue passed" : `all ${total} cues passed`;
  const parts = [`${pass} of ${total} ${total === 1 ? "cue" : "cues"} passed`];
  if (failed) parts.push(`${failed} failed`);
  if (notObserved) parts.push(`${notObserved} not observed`);
  return parts.join(", ");
}

type BySong = Record<string, BenchResult[]>;

function load(): BySong {
  try {
    const raw = JSON.parse(globalThis.localStorage?.getItem(STORAGE_KEY) ?? "{}") as unknown;
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
    const out: BySong = {};
    for (const [key, list] of Object.entries(raw as Record<string, unknown>)) {
      if (!key || !Array.isArray(list)) continue;
      const kept = list.flatMap((item) => {
        try {
          return [checkBenchResult({ format: BENCH_RESULT_FORMAT, ...(item as object) })];
        } catch {
          return [];
        }
      });
      if (kept.length) out[key] = kept.slice(-MAX_BENCH_RESULTS);
    }
    return out;
  } catch {
    return {};
  }
}

function save(bySong: BySong): void {
  try {
    globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify(bySong));
  } catch {
    // A full or blocked store loses the result on restart only.
  }
}

export type AddOutcome = "added" | "replaced" | "kept";

interface BenchResultsState {
  bySong: BySong;
  /** Keeps the result with the song. A newer run of the same test replaces the older one; an older or identical one changes nothing. */
  add(songKey: string, result: BenchResult): AddOutcome;
  forget(songKey: string, id: string): void;
}

export const useBenchResults = create<BenchResultsState>((set, get) => ({
  bySong: load(),
  add(songKey, result) {
    const list = get().bySong[songKey] ?? [];
    const id = benchResultId(result);
    const same = list.find((item) => benchResultId(item) === id);
    if (same && Date.parse(same.recordedAt) >= Date.parse(result.recordedAt)) return "kept";
    const next = [...list.filter((item) => item !== same), result]
      .sort((a, b) => Date.parse(a.recordedAt) - Date.parse(b.recordedAt))
      .slice(-MAX_BENCH_RESULTS);
    const bySong = { ...get().bySong, [songKey]: next };
    set({ bySong });
    save(bySong);
    return same ? "replaced" : "added";
  },
  forget(songKey, id) {
    const list = (get().bySong[songKey] ?? []).filter((item) => benchResultId(item) !== id);
    const bySong = { ...get().bySong };
    if (list.length) bySong[songKey] = list;
    else delete bySong[songKey];
    set({ bySong });
    save(bySong);
  },
}));

const sameSetup = (a: BenchResult, b: BenchResult) => testTarget(a) === testTarget(b) && a.transport === b.transport && a.output === b.output;

/**
 * The newer saved test of the same part over the same transport and output that matches the song as it is now, when `result` no longer
 * does. Such a result is superseded rather than a warning: the song changed and was tested again.
 */
export function supersedingResult(
  result: BenchResult,
  results: readonly BenchResult[],
  sheet: Parameters<typeof matchBenchResult>[1],
): BenchResult | null {
  if (matchBenchResult(result, sheet).matches) return null;
  return [...results].reverse().find((other) =>
    other !== result && sameSetup(other, result) && Date.parse(other.recordedAt) > Date.parse(result.recordedAt) && matchBenchResult(other, sheet).matches,
  ) ?? null;
}

/** For tests: forget every result. */
export function resetBenchResultsForTests(): void {
  useBenchResults.setState({ bySong: {} });
  try {
    globalThis.localStorage?.removeItem(STORAGE_KEY);
  } catch {
    // Nothing to clear.
  }
}

/**
 * One line for the RC-10R checklist from the newest RC-10R result of the song, or null when the song has none. `ok` only when the
 * result still matches the song and every replayed cue passed.
 */
export function rc10rBenchLine(results: readonly BenchResult[], sheet: Parameters<typeof matchBenchResult>[1]): { ok: boolean; text: string } | null {
  const rc10r = [...results].reverse().filter((item) => "device" in item.test.filter && sameDevice(item.test.filter.device, "RC-10R"));
  // The newest test that still matches the song speaks for it; an older test of cues that have since changed only shows when none does.
  const result = rc10r.find((item) => matchBenchResult(item, sheet).matches) ?? rc10r[0];
  if (!result) return null;
  const when = `${testDate(result)}, ${result.transport}`;
  const match = matchBenchResult(result, sheet);
  if (!match.matches) return { ok: false, text: `Bench test no longer matches this song's cues (tested ${when}): ${match.reason}` };
  const { pass } = resultCounts(result);
  return { ok: result.events.length > 0 && pass === result.events.length, text: `Bench test on ${when}: ${countsText(result)}` };
}
