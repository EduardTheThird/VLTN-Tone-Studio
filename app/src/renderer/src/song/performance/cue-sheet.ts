// The song's timed MIDI as data (spec 208): the rows of "Preview MIDI cues" and the `cue-sheet-v1` file that RC-10R Workbench replays
// on the bench. Pure, so the preview, the export and their tests read the same events. No MIDI is sent.

import { expandSectionCues, unmatchedSectionCues, type Cue, type MidiTrigger } from "./chart";

export const CUE_SHEET_FORMAT = "cue-sheet-v1";
/** The most messages a sheet holds; the bench refuses longer ones. */
export const CUE_SHEET_LIMIT = 5000;

const TRIGGER_LABELS = { load: "On load", prepare: "Before the song", play: "On play/resume", stop: "On pause/stop", end: "On end" } as const;

export const hexBytes = (bytes: readonly number[]) => bytes.map((byte) => byte.toString(16).padStart(2, "0").toUpperCase()).join(" ");

export interface CuePreviewRow {
  when: string;
  title: string;
  source: string;
  bytes: string;
  status: string;
}

/** Every message the song sends, triggers first and then in song time, with section cues placed on their sections. */
export function previewCueRows(cues: readonly Cue[], sections: readonly { name: string; start: number }[], start: number, end: number | undefined): CuePreviewRow[] {
  const timeline = expandSectionCues([...cues], sections).filter((cue) => !cue.trigger).sort((a, b) => a.time - b.time);
  const events = [...cues.filter((cue) => cue.trigger && cue.trigger !== "section"), ...timeline];
  return events.flatMap((cue) => cue.messages.map((bytes) => ({
    when: cue.trigger && cue.trigger !== "section" ? TRIGGER_LABELS[cue.trigger] : `${cue.time.toFixed(3)} s`,
    title: cue.label || cue.text,
    source: `${cue.fromFile ? "MIDI file" : "Chart"}${cue.role ? `, to >${cue.role}` : ""}`,
    bytes: hexBytes(bytes),
    status: !cue.trigger && (cue.time < start || (end !== undefined && cue.time > end)) ? "Outside trim" : "",
  })));
}

export interface CueSheetMessage {
  atSec: number;
  bytes: number[];
  label: string;
  device: string | null;
}

/**
 * What the sheet does not carry, so the bench can say what its replay leaves out (spec 221). It sits beside the messages in the same
 * `cue-sheet-v1` file; an older reader ignores it. Counts only: no bytes, no destinations, nothing to send.
 */
export interface CueSheetCoverage {
  /** Messages in the sheet. */
  timed: number;
  /** Messages sent at a moment rather than a song time (On load, On play, …), by trigger. The bench cannot replay these. */
  lifecycle: Partial<Record<MidiTrigger, number>>;
  /** Section cues that match no section of the song, so they have no time and are not sent. */
  unplaced: number;
  /** Messages that are not one well-formed MIDI message. */
  malformed: number;
  /** Messages past the bench's limit. */
  capped: number;
  /** Channel messages with no one pedal on their channel (shared or unknown), so the sheet names no device for them. */
  ambiguous: number;
  /** Where the times come from: a steady tempo, or the song's recorded beats, which a steady-tempo replay cannot follow. */
  tempo: "steady" | "beats";
}

export interface CueSheet {
  format: typeof CUE_SHEET_FORMAT;
  song: string;
  bpm: number;
  beatsPerBar: number;
  firstBeatSec: number;
  clock: { on: boolean; follows: "tempo" | "beats" };
  messages: CueSheetMessage[];
  coverage: CueSheetCoverage;
}

export interface CueSheetInput {
  song: string;
  bpm: number;
  beatsPerBar: number;
  firstBeatSec: number;
  clock: boolean;
  /** The clock follows the recorded beats rather than a steady tempo. */
  clockFollowsBeats: boolean;
  cues: readonly Cue[];
  sections: readonly { name: string; start: number }[];
  /** The rig's pedals and their channels (1–16), to name the device a channel message is for. */
  pedals: readonly { name: string; channel: number }[];
}

/** One complete MIDI message: a status byte, then data bytes, as long as the status needs; SysEx ends with F7. */
function isOneMessage(bytes: readonly number[]): boolean {
  const [status] = bytes;
  if (status === undefined || status < 0x80 || status > 0xff || bytes.some((byte, i) => !Number.isInteger(byte) || (i > 0 && byte > 0x7f && !(status === 0xf0 && i === bytes.length - 1)))) return false;
  if (status === 0xf0) return bytes.length >= 2 && bytes.length <= 512 && bytes.at(-1) === 0xf7;
  const kind = status & 0xf0;
  const length = kind === 0xc0 || kind === 0xd0 ? 2 : kind < 0xf0 ? 3 : status === 0xf2 ? 3 : status === 0xf1 || status === 0xf3 ? 2 : 1;
  return bytes.length === length;
}

/**
 * The song's timed messages as a `cue-sheet-v1` file. Trigger cues (on load, on play, …) have no song time and are left out. Pedal rhythm
 * cues are the RC-10R's; any other channel message is named after the one pedal on its channel, or left unnamed when the channel is
 * shared or unknown. Messages that are not one well-formed MIDI message, and any past the bench's limit, are skipped, with their count returned.
 */
export function buildCueSheet(input: CueSheetInput): { sheet: CueSheet; skipped: number } {
  const byChannel = new Map<number, string | null>();
  for (const { name, channel } of input.pedals) byChannel.set(channel, byChannel.has(channel) && byChannel.get(channel) !== name ? null : name);
  const timed = expandSectionCues([...input.cues], input.sections).filter((cue) => !cue.trigger && Number.isFinite(cue.time) && cue.time >= 0);
  const lifecycle: Partial<Record<MidiTrigger, number>> = {};
  for (const cue of input.cues) {
    if (!cue.trigger || cue.trigger === "section") continue;
    lifecycle[cue.trigger] = (lifecycle[cue.trigger] ?? 0) + cue.messages.length;
  }
  const unplaced = unmatchedSectionCues(input.cues, input.sections).reduce((sum, cue) => sum + cue.messages.length, 0);
  let skipped = 0;
  const messages: CueSheetMessage[] = [];
  for (const cue of timed) {
    for (const bytes of cue.messages) {
      if (!isOneMessage(bytes)) {
        skipped++;
        continue;
      }
      const channel = bytes[0] < 0xf0 ? (bytes[0] & 0x0f) + 1 : null;
      const device = cue.managed === "rhythm" ? "RC-10R" : channel === null ? null : byChannel.get(channel) ?? null;
      messages.push({ atSec: Math.round(cue.time * 1e6) / 1e6, bytes: [...bytes], label: (cue.label || cue.text).slice(0, 200), device });
    }
  }
  messages.sort((a, b) => a.atSec - b.atSec);
  const malformed = skipped;
  if (messages.length > CUE_SHEET_LIMIT) skipped += messages.splice(CUE_SHEET_LIMIT).length;
  const ambiguous = messages.filter(({ bytes, device }) => device === null && bytes[0] < 0xf0).length;
  return {
    sheet: {
      format: CUE_SHEET_FORMAT,
      song: (input.song.trim() || "Untitled song").slice(0, 200),
      bpm: input.bpm,
      beatsPerBar: input.beatsPerBar,
      firstBeatSec: Math.max(0, input.firstBeatSec),
      clock: { on: input.clock, follows: input.clockFollowsBeats ? "beats" : "tempo" },
      messages,
      coverage: {
        timed: messages.length,
        lifecycle,
        unplaced,
        malformed,
        capped: skipped - malformed,
        ambiguous,
        tempo: input.clockFollowsBeats ? "beats" : "steady",
      },
    },
    skipped,
  };
}

const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

/** One sentence on what the sheet leaves out, for the export note. Empty when it leaves nothing out. */
export function coverageText(coverage: CueSheetCoverage): string {
  const parts: string[] = [];
  const lifecycle = (Object.keys(TRIGGER_LABELS) as MidiTrigger[]).filter((trigger) => coverage.lifecycle[trigger]);
  if (lifecycle.length) {
    const count = lifecycle.reduce((sum, trigger) => sum + (coverage.lifecycle[trigger] ?? 0), 0);
    parts.push(`${plural(count, "trigger message")} (${lifecycle.map((trigger) => TRIGGER_LABELS[trigger]).join(", ")})`);
  }
  if (coverage.unplaced) parts.push(`${plural(coverage.unplaced, "section cue message")} with no matching section`);
  if (coverage.malformed) parts.push(`${plural(coverage.malformed, "malformed message")}`);
  if (coverage.capped) parts.push(`${plural(coverage.capped, "message")} over the bench's limit`);
  const left = parts.length ? `Not in the sheet: ${parts.join(", ")}.` : "";
  const unnamed = coverage.ambiguous ? ` ${plural(coverage.ambiguous, "message is", "messages are")} on a shared or unknown channel, so no device is named.` : "";
  const beats = coverage.tempo === "beats" ? " The song follows its recorded beats, so a bench replay at a steady tempo is a steady tempo test only." : "";
  return `${left}${unnamed}${beats}`.trim();
}
