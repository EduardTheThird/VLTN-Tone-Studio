// The RC-10R's global settings (ROLAND/DATA/SYSTEM1.RC0 and SYSTEM2.RC0). Read-only (spec 174). The reading itself is the shared
// rc10r-core (spec 194, vendored from RC-10R Workbench); this names the fields the app compares.
import { ccFromIndex, readSystemPair } from "./rc10r-core/system.mjs";

/** The MIDI fields the app compares, by their XML tag. */
export const RC10R_SYSTEM_CC_FIELDS = {
  rhythmStart: "RhyStrCc",
  rhythmDivision: "RhyDivCc",
  rhythmFill: "RhyFilCc",
  rhythmStop: "RhyStpCc",
  rhythmBreak: "RhybrkCc",
  rhythmLevel: "RhyLvlCc",
  loopStart: "LoopStrCc",
  loopStop: "LoopStpCc",
  loopUndoRedo: "LoopUnRdCc",
} as const;
export type Rc10rSystemCcField = keyof typeof RC10R_SYSTEM_CC_FIELDS;

export interface Rc10rSystemSettings {
  /** Receive channel for rhythm and looper control, 1–16, or null when OFF. */
  controlChannel: number | null;
  /** Receive channel for drum notes (spec 159), 1–16, or null when OFF. */
  noteChannel: number | null;
  /** Transmit channel, 1–16, or null when OFF. */
  transmitChannel: number | null;
  programChangeOut: boolean;
  clockOut: boolean;
  /** Raw SYNC CLOCK value; its menu order is not confirmed yet. */
  syncClock: number;
  /** Decoded CC numbers (1–31 or 64–95), or null when OFF or not in the file (see `missing`). */
  cc: Record<Rc10rSystemCcField, number | null>;
  /**
   * CC fields this firmware's file does not hold (spec 194). The file still reads; a check of a song that uses one of them says so
   * instead of comparing. Channels, PC OUT, CLOCK OUT and SYNC CLOCK are always required. Readings saved before this field are complete.
   */
  missing?: Rc10rSystemCcField[];
  /** The save counter of the copy that was read. */
  counter: number;
}

/** The pedal's CC menu lists OFF, CC#1–31, then CC#64–95; the file stores the menu index. */
export const rc10rCcFromIndex = (index: number): number | null => ccFromIndex(index);

/** Reads the current copy of the pair. Both copies must parse and agree on every MIDI field (the core's rule, pending 194-H1). */
export function readRc10rSystemPair(first: Uint8Array, second: Uint8Array): Rc10rSystemSettings {
  const settings = readSystemPair(first, second);
  const fields = Object.entries(RC10R_SYSTEM_CC_FIELDS) as [Rc10rSystemCcField, string][];
  return {
    controlChannel: settings.controlChannel,
    noteChannel: settings.noteChannel,
    transmitChannel: settings.transmitChannel,
    programChangeOut: settings.pcOut,
    clockOut: settings.clockOut,
    syncClock: settings.syncClock,
    cc: Object.fromEntries(fields.map(([key, tag]) => [key, settings.cc[tag] ?? null])) as Record<Rc10rSystemCcField, number | null>,
    missing: fields.filter(([, tag]) => settings.missing.includes(tag)).map(([key]) => key),
    counter: settings.counter,
  };
}

/** What a song's cues expect from the pedal. Undefined entries are not used by the song and are not checked. */
export interface Rc10rExpectations {
  channel: number;
  rhythmStart: number;
  rhythmDivision: number;
  rhythmFill: number;
  rhythmStop: number;
  rhythmBreak?: number;
  rhythmLevel?: number;
  /** Set when the song asks the pedal to play the app's drum notes. */
  noteChannel?: number;
}

export interface Rc10rSettingCheck {
  id: string;
  label: string;
  ok: boolean;
  pedal: string;
  app: string;
}

const ccText = (value: number | null) => (value === null ? "OFF" : `CC#${value}`);
const channelText = (value: number | null) => (value === null ? "OFF" : `channel ${value}`);

/** One line per setting the song uses: what the pedal has and what the app sends. */
export function checkRc10rSettings(settings: Rc10rSystemSettings, expected: Rc10rExpectations): Rc10rSettingCheck[] {
  const checks: Rc10rSettingCheck[] = [
    {
      id: "channel",
      label: "Control channel (RX CTRL CH)",
      ok: settings.controlChannel === expected.channel,
      pedal: channelText(settings.controlChannel),
      app: channelText(expected.channel),
    },
  ];
  const cc = (id: Rc10rSystemCcField, label: string, value: number | undefined) => {
    if (value === undefined) return;
    const absent = settings.missing?.includes(id);
    checks.push({ id, label, ok: !absent && settings.cc[id] === value, pedal: absent ? "Not in the pedal's settings file" : ccText(settings.cc[id]), app: ccText(value) });
  };
  cc("rhythmStart", "Rhythm start", expected.rhythmStart);
  cc("rhythmDivision", "Rhythm division (pattern change)", expected.rhythmDivision);
  cc("rhythmFill", "Rhythm fill", expected.rhythmFill);
  cc("rhythmStop", "Rhythm stop", expected.rhythmStop);
  cc("rhythmBreak", "Rhythm break", expected.rhythmBreak);
  cc("rhythmLevel", "Rhythm level", expected.rhythmLevel);
  if (expected.noteChannel !== undefined)
    checks.push({
      id: "noteChannel",
      label: "Drum notes (RX NOTE CH)",
      ok: settings.noteChannel === expected.noteChannel,
      pedal: channelText(settings.noteChannel),
      app: channelText(expected.noteChannel),
    });
  return checks;
}
