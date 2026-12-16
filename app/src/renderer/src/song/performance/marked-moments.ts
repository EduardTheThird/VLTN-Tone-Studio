// Spec 236: rehearse the mistake. A "Mark this moment" press during a song also keeps where it fell in that song (source-song
// seconds), so after the gig the performer can turn the mark into a rehearsal range a couple of bars either side. The marks live on
// this computer only, apart from the song's saved options, so marking never writes to the song library mid-show. A mark that cannot
// be kept is dropped quietly: it never touches playback.

import { create } from "zustand";
import type { BeatGrid } from "@/song/band/beat-grid";
import { barStarts } from "@/song/band/timing";

export interface MarkedMoment {
  id: string;
  /** Source-song seconds the mark fell at */
  at: number;
  /** When it was marked (ms since 1970) */
  when: number;
}

/** The most marks one song keeps. The oldest goes first. */
export const MAX_MARKED_MOMENTS = 12;
/** Bars kept either side of a mark when it becomes a range */
export const MARK_BARS_AROUND = 2;
const STORAGE_KEY = "vltn.marked-moments.v1";

type BySong = Record<string, MarkedMoment[]>;

/** Keeps the well-formed marks of each song, newest last, at most MAX_MARKED_MOMENTS each. */
export function cleanMarks(raw: unknown): BySong {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out: BySong = {};
  for (const [key, list] of Object.entries(raw as Record<string, unknown>)) {
    if (!key || !Array.isArray(list)) continue;
    const seen = new Set<string>();
    const kept = list.filter((m): m is MarkedMoment => {
      if (!m || typeof m !== "object") return false;
      const { id, at, when } = m as Record<string, unknown>;
      if (typeof id !== "string" || !id || seen.has(id)) return false;
      if (typeof at !== "number" || !Number.isFinite(at) || at < 0) return false;
      if (typeof when !== "number" || !Number.isFinite(when)) return false;
      seen.add(id);
      return true;
    }).map(({ id, at, when }) => ({ id, at, when }));
    if (kept.length) out[key] = kept.slice(-MAX_MARKED_MOMENTS);
  }
  return out;
}

function load(): BySong {
  try {
    return cleanMarks(JSON.parse(globalThis.localStorage?.getItem(STORAGE_KEY) ?? "{}"));
  } catch {
    return {};
  }
}

function save(bySong: BySong): void {
  try {
    globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify(bySong));
  } catch {
    // A full or blocked store loses the mark on restart only. The show goes on.
  }
}

interface MarkedMoments {
  bySong: BySong;
  mark: (songKey: string, at: number, when?: number) => void;
  forget: (songKey: string, id: string) => void;
}

let counter = 0;
const newId = (when: number): string => `${when.toString(36)}-${(counter++).toString(36)}`;

export const useMarkedMoments = create<MarkedMoments>()((set, get) => ({
  bySong: load(),
  mark: (songKey, at, when = Date.now()) => {
    if (!songKey || !Number.isFinite(at) || at < 0) return;
    const list = [...(get().bySong[songKey] ?? []), { id: newId(when), at, when }].slice(-MAX_MARKED_MOMENTS);
    const bySong = { ...get().bySong, [songKey]: list };
    set({ bySong });
    save(bySong);
  },
  forget: (songKey, id) => {
    const list = (get().bySong[songKey] ?? []).filter((m) => m.id !== id);
    const bySong = { ...get().bySong };
    if (list.length) bySong[songKey] = list;
    else delete bySong[songKey];
    set({ bySong });
    save(bySong);
  },
}));

/** Records a mark for the loaded song. Never throws, so a mark can never stop the action that made it. */
export function markSongMoment(songKey: string | undefined, at: number | undefined): void {
  try {
    if (songKey && at !== undefined) useMarkedMoments.getState().mark(songKey, at);
  } catch {
    // Dropped: marks never affect playback.
  }
}

/** For tests: forgets every mark, here and in storage. */
export function resetMarkedMomentsForTests(): void {
  useMarkedMoments.setState({ bySong: {} });
  save({});
}

/**
 * The range from `bars` bars before the bar a mark fell in to `bars` bars after it, in source-song seconds, kept inside the song. A
 * mark before the first bar starts the range at the top of the song. Null when the grid has no bars or the range would be too short.
 */
export function barWindow(grid: BeatGrid, at: number, length: number, bars = MARK_BARS_AROUND): { start: number; end: number } | null {
  const starts = barStarts(grid).map((index) => grid.beats[index]).filter((t) => Number.isFinite(t));
  if (!starts.length || !(length > 0)) return null;
  let bar = -1;
  for (let k = 0; k < starts.length; k++) if (starts[k] <= at + 1e-6) bar = k;
  const startIndex = bar - bars;
  const start = bar < 0 || startIndex < 0 ? 0 : starts[startIndex];
  const endIndex = bar + 1 + bars;
  const lastBar = starts.length > 1 ? starts[starts.length - 1] - starts[starts.length - 2] : 0;
  const end = endIndex < starts.length ? starts[endIndex] : starts[starts.length - 1] + lastBar * (endIndex - starts.length + 1);
  const clamped = { start: round(Math.max(0, start)), end: round(Math.min(length, end)) };
  return clamped.end - clamped.start >= 0.5 ? clamped : null;
}

const round = (s: number): number => Math.round(s * 100) / 100;

/** "1:23.4", the song time of a mark. */
export function markTime(at: number): string {
  const tenths = Math.floor(at * 10);
  const min = Math.floor(tenths / 600);
  const sec = ((tenths % 600) / 10).toFixed(1).padStart(4, "0");
  return `${min}:${sec}`;
}
