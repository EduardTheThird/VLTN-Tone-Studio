import { sanitizeBindings } from "./bindings";
import type { MidiConfiguration } from "./midi-configuration";
import { macroProblems, type MidiMacro } from "./midi-macros";
import { sanitizeTriggerSettings } from "./song-triggers";
import { isTimecodeRate } from "./timecode";

export type ControlSettings = Pick<MidiConfiguration, "bindings" | "macros" | "songTriggers" | "tempoOnStart" | "tempoChannel" | "timecode">;
export interface ControlSetup {
  format: "setlist-midi-controls-v1";
  name: string;
  settings: ControlSettings;
}
export const CONTROL_SETUP_LIMIT = 30;
export const CONTROL_FILE_LIMIT = 512 * 1024;
const key = "setlist-midi.control-setups.v1";

function isMacro(raw: unknown): raw is MidiMacro {
  if (!raw || typeof raw !== "object") return false;
  const item = raw as Partial<MidiMacro>;
  return typeof item.code === "string" && typeof item.label === "string" && Array.isArray(item.commands)
    && item.commands.every((command) => typeof command === "string" && command.length <= 4096);
}

export function controlSetup(name: string, config: ControlSettings): ControlSetup {
  const { bindings, macros, songTriggers, tempoOnStart, tempoChannel, timecode } = config;
  return parseControlSetup({ format: "setlist-midi-controls-v1", name: name.trim(), settings: { bindings, macros, songTriggers, tempoOnStart, tempoChannel, timecode } });
}

export function parseControlSetup(raw: unknown): ControlSetup {
  const { format, name, settings } = (raw ?? {}) as Partial<ControlSetup>;
  if (format !== "setlist-midi-controls-v1" || typeof name !== "string" || !name.trim() || name.length > 64 || !settings) {
    throw new Error("Choose a Setlist MIDI control setup with a name of 1–64 characters.");
  }
  const { bindings, macros, songTriggers, tempoOnStart, tempoChannel, timecode } = settings;
  if (!Array.isArray(bindings) || bindings.length > 200 || !Array.isArray(macros) || macros.length > 128 || !macros.every(isMacro)
    || typeof tempoOnStart !== "boolean" || !Number.isInteger(tempoChannel) || tempoChannel < 1 || tempoChannel > 16
    || !timecode || typeof timecode.enabled !== "boolean" || !isTimecodeRate(timecode.fps)) {
    throw new Error("The control setup contains invalid settings.");
  }
  const safeBindings = sanitizeBindings(bindings);
  if (safeBindings.length !== bindings.length) throw new Error("The setup has invalid or conflicting bindings.");
  const [problem] = macroProblems(macros);
  if (problem) throw new Error(problem);
  return { format, name: name.trim(), settings: {
    bindings: safeBindings,
    macros: macros.map(({ code, label, commands }) => ({ code, label, commands: [...commands] })),
    songTriggers: sanitizeTriggerSettings(songTriggers),
    tempoOnStart,
    tempoChannel,
    timecode: { enabled: timecode.enabled, fps: timecode.fps },
  } };
}

export function readControlSetups(): ControlSetup[] {
  try {
    const data: unknown = JSON.parse(localStorage.getItem(key) || "[]");
    return Array.isArray(data) ? data.slice(0, CONTROL_SETUP_LIMIT).flatMap((raw) => {
      try { return [parseControlSetup(raw)]; } catch { return []; }
    }) : [];
  } catch {
    return [];
  }
}

export function writeControlSetups(setups: ControlSetup[]): void {
  localStorage.setItem(key, JSON.stringify(setups));
}
