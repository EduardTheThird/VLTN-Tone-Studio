// Spec 243: what uses this slot, one step further than the presets. A SnapTone or IR slot is played by presets, and a song's cues recall
// those presets, so replacing the slot changes how those songs sound. The songs are read from the library on this computer: a song whose
// chart cannot be read, or that recalls a preset by number only, is named apart, so a short list is never taken for a complete one.
import type { DeviceKey } from "@shared/devices";
import type { MidiMacro } from "@/song/performance/midi-macros";
import { parseChart } from "@/song/performance/chart";
import { splitCues } from "@/song/performance/midi-destinations";
import { presetCueTarget } from "@/song/performance/pedal-preset-names";
import type { PresetRef } from "./usage";

export interface SongRecall {
  id: string;
  title: string;
  /** How many of the song's cues recall the preset. */
  cues: number;
}

export interface SongUsage {
  /** Preset slot → songs whose cues recall it on this model: a bank and program change labelled for this model. */
  byPreset: Map<number, SongRecall[]>;
  /** Songs whose chart could not be read. Their recalls are unknown. */
  unchecked: string[];
  /** Songs with a bank and program change that has no label, so the pedal it is for is not known. */
  numberOnly: string[];
}

export interface SongForUsage {
  id: string;
  title: string;
  settings: Record<string, string>;
}

const MODEL_LABEL = /^GP-1([58])0:/;
const MODELS: Partial<Record<DeviceKey, "gp150" | "gp180">> = { gp150: "gp150", gp180: "gp180" };

/** Which presets of `model` each saved song recalls. Only the GP-150 and GP-180 label their preset cues; other models get an empty index. */
export function buildSongUsage(songs: readonly SongForUsage[], model: DeviceKey, macros: readonly MidiMacro[] = []): SongUsage {
  const usage: SongUsage = { byPreset: new Map(), unchecked: [], numberOnly: [] };
  const wanted = MODELS[model];
  if (!wanted) return usage;
  for (const song of songs) {
    let cues;
    try {
      cues = splitCues(parseChart(song.settings[""] ?? "", macros)).main;
    } catch {
      usage.unchecked.push(song.title);
      continue;
    }
    const counts = new Map<number, number>();
    let unlabelled = false;
    for (const cue of cues) {
      if (cue.messages.length !== 2) continue;
      const channel = (cue.messages[0][0] & 15) + 1;
      const target = presetCueTarget(cue, channel);
      if (!target) continue;
      // The bytes say which slot; the label says which pedal. A label from the preset picker or the memory recall names the model even
      // when its name part was edited by hand. A cue labelled for another pedal is that pedal's; one with no label could be anyone's.
      const named = MODEL_LABEL.exec(cue.label ?? "");
      if (named) {
        if ((named[1] === "5" ? "gp150" : "gp180") === wanted) counts.set(target.slot, (counts.get(target.slot) ?? 0) + 1);
      } else if (!cue.label?.trim()) unlabelled = true;
    }
    if (unlabelled) usage.numberOnly.push(song.title);
    for (const [slot, count] of counts) usage.byPreset.set(slot, [...(usage.byPreset.get(slot) ?? []), { id: song.id, title: song.title, cues: count }]);
  }
  for (const list of usage.byPreset.values()) list.sort((a, b) => a.title.localeCompare(b.title));
  return usage;
}

/** The songs that recall any of the presets using a slot, each once, with the presets it recalls. */
export function songsUsingSlot(presets: readonly PresetRef[], usage: SongUsage): { id: string; title: string; presets: PresetRef[] }[] {
  const bySong = new Map<string, { id: string; title: string; presets: PresetRef[] }>();
  for (const preset of presets) {
    for (const song of usage.byPreset.get(preset.slot) ?? []) {
      const entry = bySong.get(song.id) ?? { id: song.id, title: song.title, presets: [] };
      entry.presets.push(preset);
      bySong.set(song.id, entry);
    }
  }
  return [...bySong.values()].sort((a, b) => a.title.localeCompare(b.title));
}

/** One sentence for the slot's tip: the songs, and what was not checked. Empty when no song was read. */
export function songUsageText(presets: readonly PresetRef[], usage: SongUsage | null, presetLabel: (slot: number) => string): string {
  if (!usage) return "";
  const songs = songsUsingSlot(presets, usage);
  const parts: string[] = [];
  if (presets.length) {
    parts.push(songs.length
      ? `Recalled by ${songs.map((song) => `${song.title} (${song.presets.map((p) => presetLabel(p.slot)).join(", ")})`).join(", ")}`
      : "No saved song recalls those presets");
  }
  const notCounted = [...usage.unchecked, ...usage.numberOnly];
  if (notCounted.length) {
    const named = notCounted.slice(0, 3).join(", ") + (notCounted.length > 3 ? ` and ${notCounted.length - 3} more` : "");
    parts.push(`Not checked: ${named} (a chart that can't be read, or a preset recalled by number only)`);
  }
  return parts.join(". ");
}
