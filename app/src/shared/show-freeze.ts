/*
 * Frozen shows (spec 219, pure). "Freeze for tonight" records what a playlist is at that moment: its entries in order (a smart playlist's
 * rules resolved to the songs they pick) and, for each entry, a short fingerprint of each part of the saved song that changes what is
 * played: the audio files, the track mix, the chart, the tempo, the lyrics, the rest of the song's settings and the entry's own settings.
 * Nothing is copied, so a frozen show costs a few hundred bytes. Later, `showChanges` lists everything that differs from the frozen copy, so
 * a folder edit, a smart rule or a re-saved song can no longer change the show without the performer seeing it before the doors open.
 */
import type { EntryOverride } from "./entry-overrides";
import type { LibrarySong } from "./song-library";

/** The parts of a song a frozen show keeps a fingerprint of, in the order they are named. */
export const FROZEN_PARTS = ["audio", "mix", "chart", "tempo", "lyrics", "setup", "entry"] as const;
export type FrozenPart = (typeof FROZEN_PARTS)[number];

/** How each part is named to the performer. */
export const FROZEN_PART_LABELS: Record<FrozenPart, string> = {
  audio: "audio",
  mix: "track mix",
  chart: "chart",
  tempo: "tempo",
  lyrics: "lyrics",
  setup: "song settings",
  entry: "set entry settings",
};

export interface FrozenEntry {
  songId: string;
  /** The title when the show was frozen, so a song that has since left the library can still be named. */
  title: string;
  parts: Record<FrozenPart, string>;
}

export interface FrozenShow {
  /** When the show was frozen, ISO 8601. */
  at: string;
  entries: FrozenEntry[];
}

/** At most this many entries are frozen, the same bound as a playlist's entries. */
export const FROZEN_MAX = 10000;

type FrozenSong = Pick<LibrarySong, "id" | "title" | "duration" | "audio" | "settings" | "chart">;

/** A 53-bit string hash as 14 hex digits. Not for security: it only has to tell a changed part from the same one. */
export function fingerprint(text: string): string {
  let h1 = 0xdeadbeef,
    h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16).padStart(14, "0");
}

/** Options that are notes for the player and change nothing that sounds or shows on stage. */
const NOTE_OPTIONS = ["rehearsalRanges", "lyricTimings", "previousChart", "lyricsMade", "lyricsLanguage"];

/** A song's options without its notes, and null when nothing is left. A value that cannot be read counts as it is. */
function playedOptions(json: string | undefined): unknown {
  try {
    const kept = Object.entries(JSON.parse(json || "{}") as object).filter(([name]) => !NOTE_OPTIONS.includes(name));
    return kept.length ? kept : null;
  } catch {
    return json;
  }
}

/** The fingerprint of each part of one entry: the saved song and the entry's own settings. */
export function entryParts(song: FrozenSong, override: EntryOverride | null | undefined): Record<FrozenPart, string> {
  const s = song.settings;
  const part = (value: unknown) => fingerprint(JSON.stringify(value ?? null));
  return {
    audio: part([song.duration, song.audio.map((a) => [a.name, a.file, a.sha256, a.bytes, a.frames, a.sampleRate, a.channels, a.kind])]),
    mix: part(song.audio.map((a) => [a.name, a.bus, a.gain, a.pan, a.transpose, a.muteGroups])),
    chart: part([s[""], s[":chart"], song.chart?.sha256, song.chart?.annotations?.sha256]),
    tempo: part(s[":bpm"]),
    lyrics: part(s[":lyrics"]),
    setup: part(playedOptions(s[":options"])),
    entry: part(override ?? null),
  };
}

/** Freezes the show: `ids` are its entries in order, `overrides` line up with them. An entry whose song is missing is left out. */
export function freezeShow(
  ids: readonly string[],
  songs: readonly FrozenSong[],
  overrides: readonly (EntryOverride | null)[] | undefined,
  at: string,
): FrozenShow {
  const byId = new Map(songs.map((song) => [song.id, song]));
  const entries: FrozenEntry[] = [];
  for (const [index, id] of ids.entries()) {
    const song = byId.get(id);
    if (song) entries.push({ songId: id, title: song.title, parts: entryParts(song, overrides?.[index]) });
  }
  return { at, entries };
}

export interface ShowChanges {
  /** The same songs as when it was frozen, in another order. */
  orderChanged: boolean;
  /** Songs the show now has that the frozen copy did not, with their place (counted from 1). */
  added: { title: string; position: number }[];
  /** Songs in the frozen copy the show no longer has. `gone` means the song left the library. */
  removed: { title: string; gone: boolean }[];
  /** Songs in both whose saved parts differ, with the parts that changed. */
  changed: { title: string; parts: FrozenPart[] }[];
}

/** Whether anything differs from the frozen copy. */
export const hasChanges = (c: ShowChanges): boolean => c.orderChanged || c.added.length > 0 || c.removed.length > 0 || c.changed.length > 0;

/**
 * What differs between the frozen copy and the show as it is now. A song that appears more than once is matched occurrence by occurrence,
 * in order, so a repeated encore is compared with its own frozen entry.
 */
export function showChanges(
  frozen: FrozenShow,
  ids: readonly string[],
  songs: readonly FrozenSong[],
  overrides: readonly (EntryOverride | null)[] | undefined,
): ShowChanges {
  const byId = new Map(songs.map((song) => [song.id, song]));
  const present = ids.flatMap((id, index) => (byId.has(id) ? [{ id, index }] : []));
  const waiting = new Map<string, number[]>();
  for (const [i, { id }] of present.entries()) waiting.set(id, [...(waiting.get(id) ?? []), i]);
  const matched = new Set<number>();
  const removed: ShowChanges["removed"] = [];
  const changed: ShowChanges["changed"] = [];
  const pairs: number[] = [];
  for (const entry of frozen.entries) {
    const next = waiting.get(entry.songId)?.shift();
    if (next === undefined) {
      removed.push({ title: byId.get(entry.songId)?.title ?? entry.title, gone: !byId.has(entry.songId) });
      continue;
    }
    matched.add(next);
    pairs.push(next);
    const { id, index } = present[next];
    const song = byId.get(id)!;
    const now = entryParts(song, overrides?.[index]);
    const parts = FROZEN_PARTS.filter((part) => now[part] !== entry.parts[part]);
    if (parts.length) changed.push({ title: song.title, parts });
  }
  const added = present.flatMap(({ id, index }, i) => (matched.has(i) ? [] : [{ title: byId.get(id)!.title, position: index + 1 }]));
  // The kept songs are in the frozen order when each pairs with a later entry than the one before.
  const orderChanged = pairs.some((value, i) => i > 0 && value < pairs[i - 1]);
  return { orderChanged, added, removed, changed };
}

/** The changes as lines for the performer, the order first, then removed, added and changed songs. */
export function changeLines(c: ShowChanges): string[] {
  const lines: string[] = [];
  if (c.orderChanged) lines.push("The running order changed.");
  for (const r of c.removed) lines.push(r.gone ? `${r.title} is no longer in the library.` : `${r.title} is no longer in the show.`);
  for (const a of c.added) lines.push(`${a.title} was added at ${a.position}.`);
  for (const ch of c.changed) {
    const names = ch.parts.map((part) => FROZEN_PART_LABELS[part]);
    const list = names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0];
    lines.push(`${ch.title}: ${list} changed.`);
  }
  return lines;
}

/** A frozen show's song ids, given new ids by a restore. An id not in the map is kept. */
export function remapFrozen(frozen: FrozenShow, ids: ReadonlyMap<string, string>): FrozenShow {
  return { ...frozen, entries: frozen.entries.map((entry) => ({ ...entry, songId: ids.get(entry.songId) ?? entry.songId })) };
}

const HEX = /^[0-9a-f]{14}$/;

/** Whether a stored value is a well-formed frozen show. The songs it names need not be in the library any more. */
export function isFrozenShow(value: unknown, validId: (id: string) => boolean): value is FrozenShow {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const v = value as Partial<FrozenShow>;
  if (typeof v.at !== "string" || Number.isNaN(Date.parse(v.at)) || !Array.isArray(v.entries) || v.entries.length > FROZEN_MAX) return false;
  return v.entries.every((entry: Partial<FrozenEntry>) => {
    if (!entry || typeof entry !== "object" || typeof entry.songId !== "string" || !validId(entry.songId)) return false;
    if (typeof entry.title !== "string" || entry.title.length > 300 || !entry.parts || typeof entry.parts !== "object") return false;
    // Parts this version does not know are kept as they are, and a part it knows but the copy lacks reads as changed, so a copy frozen
    // by another version never stops the library from opening.
    return Object.values(entry.parts as Record<string, unknown>).every((value) => typeof value === "string" && HEX.test(value));
  });
}
