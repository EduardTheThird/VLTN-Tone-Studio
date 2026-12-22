// Setlists: ordered pedal presets for a gig. An item points at a pedal slot and remembers the preset's name, because
// slots get overwritten: if the name in the slot changes, the setlist says so instead of silently playing another sound.
import { isDeviceKey, profileFor } from "@shared/devices";
import { SETLIST_ITEMS_MAX, SETLIST_NAME_MAX, SETLIST_NOTE_MAX, SETLISTS_MAX, type PresetSetlist, type PresetSetlistItem } from "@shared/pedal-settings";
import type { SlotName } from "@/state/device-types";

/** An item's `name` is the preset's name when it was added (or last relinked). */
export type SetlistItem = PresetSetlistItem;
export type Setlist = PresetSetlist;

export const NAME_MAX = SETLIST_NAME_MAX;
export const NOTE_MAX = SETLIST_NOTE_MAX;
export const ITEMS_MAX = SETLIST_ITEMS_MAX;
export const LISTS_MAX = SETLISTS_MAX;

export const newId = () => crypto.randomUUID();

export function move<T>(list: readonly T[], from: number, to: number): T[] {
  if (from === to || from < 0 || to < 0 || from >= list.length || to >= list.length) return [...list];
  const out = [...list];
  out.splice(to, 0, out.splice(from, 1)[0]);
  return out;
}

/** Position of the first item on `slot`, or -1. */
export const indexOfSlot = (items: readonly SetlistItem[], slot: number | null) => (slot === null ? -1 : items.findIndex((i) => i.slot === slot));

/**
 * Where the player is in the setlist when the pedal is on `slot`, or -1 when no item uses it. `lastId` is the item last reached: it is the
 * place while the pedal stays on its slot, and otherwise the next item after it that uses the slot, so a preset used twice in a set does
 * not send the player back to its first use.
 */
export function placeOf(items: readonly SetlistItem[], slot: number | null, lastId: string | null): number {
  const last = items.findIndex((i) => i.id === lastId);
  if (last < 0) return indexOfSlot(items, slot);
  for (let step = 0; step < items.length; step++) {
    const at = (last + step) % items.length;
    if (items[at].slot === slot) return at;
  }
  return -1;
}

/** The item to play after stepping `dir` from the current one; from outside the list, forward starts at the top and back at the end. Wraps around. */
export function stepIndex(current: number, dir: 1 | -1, length: number): number {
  if (length === 0) return -1;
  if (current < 0) return dir === 1 ? 0 : length - 1;
  return (current + dir + length) % length;
}

export type Drift = { kind: "ok" } | { kind: "renamed"; now: string } | { kind: "moved"; slot: number };

/**
 * Does the slot still hold the preset the item was made for? `names` is the pedal's slot list. Not loaded yet counts as
 * fine; a different name is "moved" when exactly one other slot has the remembered name, else "renamed".
 */
export function drift(item: SetlistItem, names: readonly SlotName[]): Drift {
  const same = (a: string, b: string) => a.trim() === b.trim();
  const here = names.find((n) => n.slot === item.slot);
  if (!here || same(here.name, item.name)) return { kind: "ok" };
  const elsewhere = names.filter((n) => same(n.name, item.name));
  return elsewhere.length === 1 ? { kind: "moved", slot: elsewhere[0].slot } : { kind: "renamed", now: here.name.trim() };
}

const clean = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");

/** Setlists from an exported file (fresh ids, so importing twice never collides); throws a message the UI can show. */
export function parseImport(text: string): Setlist[] {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error("This isn't a setlist file (not valid JSON).");
  }
  const lists = (data as { setlists?: unknown } | null)?.setlists;
  if (!Array.isArray(lists) || (data as { v?: unknown }).v !== 1) throw new Error("This isn't a Tone Studio setlist file.");
  return lists.map((raw: Record<string, unknown>) => {
    if (!raw || !isDeviceKey(raw.device) || !Array.isArray(raw.items)) throw new Error("A setlist in this file is damaged.");
    const { slotCount } = profileFor(raw.device);
    return {
      id: newId(),
      name: clean(raw.name, NAME_MAX).trim() || "Setlist",
      device: raw.device,
      items: raw.items.slice(0, ITEMS_MAX).map((i: Record<string, unknown>) => {
        if (!i || !Number.isInteger(i.slot) || (i.slot as number) < 0 || (i.slot as number) >= slotCount) throw new Error("A preset in this file has no valid slot.");
        return { id: newId(), slot: i.slot as number, name: clean(i.name, NAME_MAX), note: clean(i.note, NOTE_MAX) };
      }),
    };
  });
}

export const serialize = (lists: readonly Setlist[]) => JSON.stringify({ v: 1, setlists: lists }, null, 2);

/** One line of a text or CSV list, and the pedal preset it was matched to. */
export interface TextRow {
  /** Line number in the file, from 1 */
  line: number;
  /** What the line names: a slot as the pedal shows it ("07", "12-C") or a preset name */
  text: string;
  note: string;
  /** The matched slot, or null when nothing matched */
  slot: number | null;
  /** The preset's name in that slot, when the pedal's names are loaded */
  name: string;
  /**
   * slot: the line names a slot. differs: it names a slot and, next to it, a preset name the slot doesn't hold; the slot is used.
   * name: one preset has that name. several: more than one does, and the first is used. none: no match.
   */
  how: "slot" | "differs" | "name" | "several" | "none";
  /** For differs: the preset name the line gives next to the slot */
  listed?: string;
}

/** The cells of one CSV or tab-separated line. Quotes may wrap a cell, and "" inside them is a quote. */
function cells(line: string): string[] {
  const sep = line.includes("\t") ? "\t" : ",";
  const out: string[] = [];
  let cell = "",
    quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (quoted) {
      if (c === '"' && line[i + 1] === '"') (cell += '"'), i++;
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"' && !cell.trim()) (cell = ""), (quoted = true);
    else if (c === sep) out.push(cell.trim()), (cell = "");
    else cell += c;
  }
  out.push(cell.trim());
  return out;
}

const HEADERS = new Set(["preset", "presets", "slot", "name", "patch", "song"]);
const fold = (s: string) => s.trim().toLocaleLowerCase();

/**
 * Reads a plain list of presets, one per line: a slot as the pedal shows it, or a preset name, optionally followed by a note after a
 * comma or tab (CSV). Blank lines, lines starting with #, and a header row are skipped. Names are matched to `names` (the pedal's slot
 * list) without regard to case; a number is padded the way the pedal shows slots, so "7" finds "07".
 *
 * A CSV with a slot column and a name column works too: a line whose slot cell is empty is read from its name, and a name next to a
 * slot is checked against the preset in that slot instead of being kept as a note.
 */
export function parseTextImport(text: string, profile: { slotCount: number; parseSlotLabel(label: string): number | null }, names: readonly SlotName[]): TextRow[] {
  const nameAt = (slot: number) => names.find((n) => n.slot === slot)?.name.trim() ?? "";
  const slotOf = (token: string): number | null => {
    for (const label of [token, token.toUpperCase(), token.padStart(2, "0"), token.padStart(3, "0")]) {
      const slot = profile.parseSlotLabel(label);
      if (slot !== null && slot < profile.slotCount) return slot;
    }
    return null;
  };
  const rows: TextRow[] = [];
  text
    .replace(/^﻿/, "")
    .split(/\r\n|\r|\n/)
    .forEach((raw, i) => {
      if (!raw.trim() || raw.trim().startsWith("#")) return;
      // The first filled cell names the preset; an empty slot column in a CSV must not hide the name next to it.
      const row = cells(raw);
      const at = row.findIndex(Boolean);
      if (at < 0) return;
      const first = row[at];
      const rest = row.slice(at + 1);
      const isName = (cell: string) => names.some((n) => fold(n.name) === fold(cell));
      if (!rows.length && HEADERS.has(fold(first)) && slotOf(first) === null && !isName(first)) return;
      const noteOf = (cellsLeft: string[]) => cellsLeft.filter(Boolean).join(", ").slice(0, NOTE_MAX);
      const base = { line: i + 1, text: first.slice(0, NAME_MAX), note: noteOf(rest) };
      const slot = slotOf(first);
      if (slot !== null) {
        const name = nameAt(slot);
        const [next = "", ...after] = rest;
        // A name column next to the slot: the same name is not a note, and a different preset's name is a warning.
        if (next && name && fold(next) === fold(name)) return void rows.push({ ...base, note: noteOf(after), slot, name, how: "slot" });
        if (next && isName(next)) return void rows.push({ ...base, note: noteOf(after), slot, name, how: "differs", listed: next.slice(0, NAME_MAX) });
        return void rows.push({ ...base, slot, name, how: "slot" });
      }
      const found = names.filter((n) => fold(n.name) === fold(first));
      if (!found.length) return void rows.push({ ...base, slot: null, name: "", how: "none" });
      rows.push({ ...base, slot: found[0].slot, name: found[0].name.trim(), how: found.length > 1 ? "several" : "name" });
    });
  return rows.slice(0, ITEMS_MAX);
}

/** A new setlist from the matched rows of a text import. Rows that matched nothing are left out. */
export function fromTextRows(name: string, device: Setlist["device"], rows: readonly TextRow[]): Setlist {
  return {
    id: newId(),
    name: name.trim().slice(0, NAME_MAX) || "Imported setlist",
    device,
    items: rows.flatMap(({ slot, name, text, note }) => (slot === null ? [] : [{ id: newId(), slot, name: name || text, note }])),
  };
}
