// The song's timed MIDI as data (spec 208): the rows of "Preview MIDI cues" and the `cue-sheet-v1` file that RC-10R Workbench replays
// on the bench. Pure, so the preview, the export and their tests read the same events. No MIDI is sent.

import { expandSectionCues, type Cue } from "./chart";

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
    source: cue.fromFile ? "MIDI file" : "Chart",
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

export interface CueSheet {
  format: typeof CUE_SHEET_FORMAT;
  song: string;
  bpm: number;
  beatsPerBar: number;
  firstBeatSec: number;
  clock: { on: boolean; follows: "tempo" | "beats" };
  messages: CueSheetMessage[];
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
  if (messages.length > CUE_SHEET_LIMIT) skipped += messages.splice(CUE_SHEET_LIMIT).length;
  return {
    sheet: {
      format: CUE_SHEET_FORMAT,
      song: (input.song.trim() || "Untitled song").slice(0, 200),
      bpm: input.bpm,
      beatsPerBar: input.beatsPerBar,
      firstBeatSec: Math.max(0, input.firstBeatSec),
      clock: { on: input.clock, follows: input.clockFollowsBeats ? "beats" : "tempo" },
      messages,
    },
    skipped,
  };
}
