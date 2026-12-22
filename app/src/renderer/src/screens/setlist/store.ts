// Setlist state. In the desktop app the setlists live in the song library's pedal settings file (pedals.json), so library
// backups and set exports carry them; local storage keeps a copy and the current choice for this computer. The web app has
// no library file and keeps them in local storage only. The first time the library file is read without setlists, the ones
// in local storage are moved into it.
import { create } from "zustand";
import type { DeviceKey } from "@shared/devices";
import { host } from "@/host";
import { usePedalLibrary } from "@/song/performance/pedal-library";
import { ITEMS_MAX, LISTS_MAX, move, newId, NAME_MAX, NOTE_MAX, type Setlist, type SetlistItem } from "./setlist";

const KEY = "vltn.setlists.v1";

interface Saved {
  setlists: Setlist[];
  currentId: string | null;
}

function load(): Saved {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "null");
    if (v?.v === 1 && Array.isArray(v.setlists)) return { setlists: v.setlists, currentId: v.currentId ?? null };
  } catch {
    /* unreadable or blocked: start empty */
  }
  return { setlists: [], currentId: null };
}

interface SetlistState extends Saved {
  /** Stage mode is showing */
  stage: boolean;
  setStage(on: boolean): void;
  create(name: string, device: DeviceKey): void;
  select(id: string | null): void;
  rename(id: string, name: string): void;
  remove(id: string): void;
  addItem(id: string, slot: number, name: string): void;
  removeItem(id: string, itemId: string): void;
  moveItem(id: string, from: number, to: number): void;
  setNote(id: string, itemId: string, note: string): void;
  /** Point an item at another slot and/or name (after the slot list changed) */
  relink(id: string, itemId: string, to: { slot: number; name: string }): void;
  /** Throws a message the UI can show when there is no room: the library file refuses more than LISTS_MAX setlists. */
  importAll(lists: Setlist[]): void;
  /** After the setlist's presets were copied into consecutive slots from `target`: each item points at its new slot. */
  arranged(id: string, target: number): void;
}

const libraryFile = () => typeof host.song?.library?.readPedalSettings === "function";

function remember({ setlists, currentId }: Saved) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ v: 1, setlists, currentId }));
  } catch {
    /* storage full or blocked: setlists last for this session */
  }
}

export const useSetlists = create<SetlistState>((set, get) => {
  const commit = (patch: Partial<Saved>) => {
    const before = get().setlists;
    set(patch);
    remember(get());
    if (get().setlists !== before && libraryFile()) usePedalLibrary.getState().saveSetlists(get().setlists);
  };
  const edit = (id: string, f: (l: Setlist) => Setlist) => commit({ setlists: get().setlists.map((l) => (l.id === id ? f(l) : l)) });
  const editItem = (id: string, itemId: string, f: (i: SetlistItem) => SetlistItem) => edit(id, (l) => ({ ...l, items: l.items.map((i) => (i.id === itemId ? f(i) : i)) }));

  return {
    ...load(),
    stage: false,
    setStage: (stage) => set({ stage }),
    create(name, device) {
      if (get().setlists.length >= LISTS_MAX) return;
      const list: Setlist = { id: newId(), name: name.trim().slice(0, NAME_MAX) || "New setlist", device, items: [] };
      commit({ setlists: [...get().setlists, list], currentId: list.id });
    },
    select: (currentId) => commit({ currentId }),
    rename: (id, name) => edit(id, (l) => ({ ...l, name: name.trim().slice(0, NAME_MAX) || l.name })),
    remove(id) {
      const rest = get().setlists.filter((l) => l.id !== id);
      commit({ setlists: rest, currentId: get().currentId === id ? (rest[0]?.id ?? null) : get().currentId });
    },
    addItem: (id, slot, name) => edit(id, (l) => (l.items.length >= ITEMS_MAX ? l : { ...l, items: [...l.items, { id: newId(), slot, name: name.slice(0, NAME_MAX), note: "" }] })),
    removeItem: (id, itemId) => edit(id, (l) => ({ ...l, items: l.items.filter((i) => i.id !== itemId) })),
    moveItem: (id, from, to) => edit(id, (l) => ({ ...l, items: move(l.items, from, to) })),
    setNote: (id, itemId, note) => editItem(id, itemId, (i) => ({ ...i, note: note.slice(0, NOTE_MAX) })),
    relink: (id, itemId, to) => editItem(id, itemId, (i) => ({ ...i, ...to })),
    arranged: (id, target) => edit(id, (l) => ({ ...l, items: l.items.map((i, n) => ({ ...i, slot: target + n })) })),
    importAll(lists) {
      if (get().setlists.length + lists.length > LISTS_MAX) throw new Error(`Tone Studio keeps up to ${LISTS_MAX} setlists. Delete some first.`);
      commit({ setlists: [...get().setlists, ...lists], currentId: lists[0]?.id ?? get().currentId });
    },
  };
});

/** Follow the library file: adopt its setlists when it is read (and after a restore), or move local ones into it the first time. */
function follow({ loaded, setlists }: { loaded: boolean; setlists?: Setlist[] }) {
  if (!loaded || !libraryFile()) return;
  const state = useSetlists.getState();
  if (setlists === undefined) {
    if (state.setlists.length) usePedalLibrary.getState().saveSetlists(state.setlists);
    return;
  }
  if (setlists === state.setlists) return;
  const currentId = setlists.some(({ id }) => id === state.currentId) ? state.currentId : (setlists[0]?.id ?? null);
  useSetlists.setState({ setlists, currentId });
  remember(useSetlists.getState());
}
usePedalLibrary.subscribe(follow);
follow(usePedalLibrary.getState());
