import { isDeviceKey, type DeviceKey } from "./devices";
import { parsePedalProfile, type PedalProfile } from "./pedal-profile";

export const PEDAL_SETTINGS_FILE = "pedals.json";
export const DEFAULT_OWNED_PEDALS = ["valeton-gp180", "strymon-timeline", "boss-rc10r", "boss-ir200", "boss-sy200"] as const;
export const PEDAL_SETTINGS_MAX_BYTES = 8 * 1024 * 1024;

export interface PresetEntry {
  slot: number;
  name: string;
  note?: string;
}

/** One preset in a preset setlist: a pedal slot, the preset's name when it was added, and the player's note. */
export interface PresetSetlistItem {
  id: string;
  slot: number;
  name: string;
  note: string;
}

/** An ordered list of pedal slots for a gig. Slots differ between models, so a setlist belongs to one. */
export interface PresetSetlist {
  id: string;
  name: string;
  device: DeviceKey;
  items: PresetSetlistItem[];
}

export const SETLIST_NAME_MAX = 60;
export const SETLIST_NOTE_MAX = 200;
export const SETLIST_ITEMS_MAX = 500;
export const SETLISTS_MAX = 500;

export interface PedalSettingsFile {
  version: 1;
  profiles: PedalProfile[];
  channels: Record<string, number>;
  assignments: Record<string, number>;
  presets: Record<string, PresetEntry[]>;
  owned: string[];
  tempoFollow?: Record<string, boolean>;
  /** Preset setlists. Missing in files written before they moved here from the app's local storage. */
  setlists?: PresetSetlist[];
}

export const emptyPedalSettings = (): PedalSettingsFile => ({
  version: 1,
  profiles: [],
  channels: {},
  assignments: {},
  presets: {},
  owned: [],
});

const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
const profileId = (id: string) => /^[a-z0-9-]{1,80}$/.test(id) && !["constructor", "prototype"].includes(id);
const fail = (): never => {
  throw new Error("Invalid pedal settings.");
};
const channel = (n: unknown) => Number.isInteger(n) && Number(n) >= 1 && Number(n) <= 16;
const assignedCC = (n: unknown) => Number.isInteger(n) && ((Number(n) >= 1 && Number(n) <= 31) || (Number(n) >= 64 && Number(n) <= 95));

function numbers(value: unknown, validId: (id: string) => boolean, validNumber: (n: unknown) => boolean): Record<string, number> {
  if (!record(value)) return fail();
  const result: Array<[string, number]> = [];
  for (const [id, setting] of Object.entries(value)) {
    if (!validId(id) || !validNumber(setting)) return fail();
    result.push([id, Number(setting)]);
  }
  return Object.fromEntries(result);
}

const itemId = (id: unknown): id is string => typeof id === "string" && /^[A-Za-z0-9-]{1,80}$/.test(id);
const text = (value: unknown, max: number) => typeof value === "string" && value.length <= max;

function parseSetlists(value: unknown): PresetSetlist[] {
  if (!Array.isArray(value) || value.length > SETLISTS_MAX) return fail();
  const ids = new Set<string>();
  return value.map((list: unknown) => {
    if (!record(list) || !itemId(list.id) || ids.has(list.id) || !text(list.name, SETLIST_NAME_MAX) || !isDeviceKey(list.device)) return fail();
    if (!Array.isArray(list.items) || list.items.length > SETLIST_ITEMS_MAX) return fail();
    ids.add(list.id);
    const itemIds = new Set<string>();
    const items = list.items.map((item: unknown) => {
      if (!record(item) || !itemId(item.id) || itemIds.has(item.id) || typeof item.slot !== "number" || !Number.isInteger(item.slot) || item.slot < 0 || item.slot > 16_383)
        return fail();
      if (!text(item.name, SETLIST_NAME_MAX) || !text(item.note, SETLIST_NOTE_MAX)) return fail();
      itemIds.add(item.id);
      return { id: item.id, slot: item.slot, name: item.name as string, note: item.note as string };
    });
    return { id: list.id, name: list.name as string, device: list.device, items };
  });
}

/** Validates data received through library IPC or restored from a checked backup. */
export function parsePedalSettings(text: string): PedalSettingsFile {
  if (new TextEncoder().encode(text).byteLength > PEDAL_SETTINGS_MAX_BYTES) return fail();
  const data: unknown = JSON.parse(text);
  if (!record(data) || data.version !== 1 || !Array.isArray(data.profiles) || !record(data.presets)) return fail();
  const profiles = data.profiles.map((value) => parsePedalProfile(JSON.stringify(value)));
  if (new Set(profiles.map((profile) => profile.id)).size !== profiles.length) return fail();
  const channels = numbers(data.channels, profileId, channel);
  const assignments = numbers(
    data.assignments,
    (id) => {
      const colon = id.indexOf(":");
      return colon > 0 && profileId(id.slice(0, colon)) && id.length > colon + 1 && id.length <= colon + 101;
    },
    assignedCC,
  );
  const presets = Object.entries(data.presets).map(([id, entries]): [string, PresetEntry[]] => {
    if (!profileId(id) || !Array.isArray(entries) || entries.length > 1000) return fail();
    const slots = new Set<number>();
    return [
      id,
      entries.map((value: unknown) => {
        if (
          !record(value) ||
          typeof value.slot !== "number" ||
          !Number.isInteger(value.slot) ||
          value.slot < 0 ||
          value.slot > 16_383 ||
          slots.has(value.slot) ||
          typeof value.name !== "string" ||
          !value.name.trim() ||
          value.name.length > 32 ||
          (value.note !== undefined && (typeof value.note !== "string" || value.note.length > 1000))
        )
          return fail();
        slots.add(value.slot);
        return { slot: value.slot, name: value.name.trim(), ...(value.note ? { note: String(value.note) } : {}) };
      }),
    ];
  });
  const owned = data.owned ?? DEFAULT_OWNED_PEDALS;
  if (!Array.isArray(owned) || owned.some((id) => typeof id !== "string" || !profileId(id))) return fail();
  let tempoFollow: Record<string, boolean> | undefined;
  if (data.tempoFollow !== undefined) {
    if (!record(data.tempoFollow)) return fail();
    const entries = Object.entries(data.tempoFollow);
    if (entries.some(([id, value]) => !profileId(id) || typeof value !== "boolean")) return fail();
    tempoFollow = Object.fromEntries(entries) as Record<string, boolean>;
  }
  const setlists = data.setlists === undefined ? undefined : parseSetlists(data.setlists);
  return { version: 1, profiles, channels, assignments, presets: Object.fromEntries(presets), owned: [...new Set<string>(owned)],
    ...(tempoFollow ? { tempoFollow } : {}), ...(setlists ? { setlists } : {}) };
}

export interface PedalSettingsApi {
  readPedalSettings(): Promise<PedalSettingsFile | null>;
  savePedalSettings(data: PedalSettingsFile, onlyIfMissing?: boolean): Promise<PedalSettingsFile>;
}
