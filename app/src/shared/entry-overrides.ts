/*
 * Per-entry overrides (pure). A playlist entry, and a queue entry, may override a song's own end behaviour and whether the song starts by
 * itself. Overrides are kept in an array that lines up with the entries (`overrides[i]` belongs to `songs[i]`), so the entries themselves
 * stay plain song ids. A null entry, or a missing array, means "as the song is saved".
 */

export const ENTRY_END_BEHAVIOURS = ["next", "stop", "loop"] as const;
export type EntryEndBehaviour = (typeof ENTRY_END_BEHAVIOURS)[number];

export interface EntryOverride {
  /** false: the song loads and waits for Play instead of starting by itself. Missing means it starts by itself. */
  autoplay?: boolean;
  /** Replaces the song's own end behaviour for this entry. Missing means the song's own. */
  endBehaviour?: EntryEndBehaviour;
  /** A running-order instruction for this entry. */
  stageNote?: string;
  /** How to finish this song on the instrument alone if the playback stops (spec 232). Printed on the emergency strip. */
  unplugged?: UnpluggedPlan;
}

/**
 * A one-line plan for finishing a song with no playback: the last chord that is safe to hold, a phrase to repeat, the patch to select by
 * hand, the count the band follows and how it ends. Every part is optional free text, as the performer writes it.
 */
export interface UnpluggedPlan {
  chord?: string;
  phrase?: string;
  patch?: string;
  count?: string;
  ending?: string;
}

export const UNPLUGGED_PARTS = ["chord", "phrase", "patch", "count", "ending"] as const;
export const UNPLUGGED_MAX = 80;

const KEYS = ["autoplay", "endBehaviour", "stageNote", "unplugged"];
const CONTROL = /[\u0000-\u001f]/;

function isUnpluggedPlan(value: unknown): value is UnpluggedPlan {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const plan = value as Record<string, unknown>;
  return Object.entries(plan).every(
    ([key, part]) => (UNPLUGGED_PARTS as readonly string[]).includes(key) && typeof part === "string" && part.length <= UNPLUGGED_MAX && !CONTROL.test(part),
  );
}

/** The plan with its blank parts dropped, or null when nothing is left. Text is kept as typed; the sheet tidies it. */
export function normaliseUnplugged(plan: UnpluggedPlan | null | undefined): UnpluggedPlan | null {
  if (!plan) return null;
  const next: UnpluggedPlan = {};
  for (const part of UNPLUGGED_PARTS) {
    const text = plan[part];
    if (text?.trim()) next[part] = text;
  }
  return Object.keys(next).length ? next : null;
}

/** Whether a value is a well-formed override: an object with only the known keys, each of the right type. */
export function isEntryOverride(value: unknown): value is EntryOverride {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const entry = value as Record<string, unknown>;
  if (Object.keys(entry).some((key) => !KEYS.includes(key))) return false;
  if (entry.autoplay !== undefined && typeof entry.autoplay !== "boolean") return false;
  if (entry.endBehaviour !== undefined && !(ENTRY_END_BEHAVIOURS as readonly unknown[]).includes(entry.endBehaviour)) return false;
  if (entry.stageNote !== undefined && (typeof entry.stageNote !== "string" || entry.stageNote.length > 500 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(entry.stageNote))) return false;
  if (entry.unplugged !== undefined && !isUnpluggedPlan(entry.unplugged)) return false;
  return true;
}

/** The override as it is stored: defaults are dropped, and an override with nothing left is null. */
export function normaliseOverride(override: EntryOverride | null | undefined): EntryOverride | null {
  if (!override) return null;
  const next: EntryOverride = {};
  if (override.autoplay === false) next.autoplay = false;
  if (override.endBehaviour !== undefined) next.endBehaviour = override.endBehaviour;
  if (override.stageNote) next.stageNote = override.stageNote;
  const unplugged = normaliseUnplugged(override.unplugged);
  if (unplugged) next.unplugged = unplugged;
  return Object.keys(next).length ? next : null;
}

/** The overrides for `length` entries: the given ones, with null for any entry that has none. */
export function overridesFor(length: number, overrides?: readonly (EntryOverride | null)[] | null): (EntryOverride | null)[] {
  return Array.from({ length }, (_, i) => overrides?.[i] ?? null);
}

/** The overrides with entry `index` set to `override`. Other entries keep theirs. */
export function withOverride(overrides: readonly (EntryOverride | null)[], index: number, override: EntryOverride | null): (EntryOverride | null)[] {
  return overrides.map((current, i) => (i === index ? normaliseOverride(override) : current));
}
