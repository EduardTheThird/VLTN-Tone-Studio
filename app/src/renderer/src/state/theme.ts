import { create } from "zustand";

// The Performance screen's theme (spec 199): Dark for a dim stage, Daylight for glare, or follow the computer. Saved per computer.
// Following the computer never switches while a song plays: a change waits for the next stop, so the screen can't flip mid-song.

export const THEME_CHOICES = ["dark", "daylight", "system"] as const;
export type ThemeChoice = (typeof THEME_CHOICES)[number];
export type Theme = "dark" | "daylight";

export const THEME_LABELS: Record<ThemeChoice, string> = { dark: "Dark", daylight: "Daylight", system: "Follow the computer" };

const KEY = "vltn.performanceTheme";

function storage(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

function readChoice(): ThemeChoice {
  const saved = storage()?.getItem(KEY);
  return THEME_CHOICES.find((choice) => choice === saved) ?? "dark";
}

function systemTheme(): Theme {
  return globalThis.matchMedia?.("(prefers-color-scheme: light)").matches ? "daylight" : "dark";
}

const resolve = (choice: ThemeChoice): Theme => (choice === "system" ? systemTheme() : choice);

interface ThemeState {
  choice: ThemeChoice;
  /** The theme on screen now. */
  theme: Theme;
  /** A song is playing: a followed change waits. */
  playing: boolean;
  choose(choice: ThemeChoice): void;
  setPlaying(playing: boolean): void;
  /** The computer's setting changed. */
  systemChanged(): void;
}

export const useTheme = create<ThemeState>()((set, get) => ({
  choice: readChoice(),
  theme: resolve(readChoice()),
  playing: false,
  // An explicit choice applies at once, even mid-song: the performer asked for it.
  choose(choice) {
    storage()?.setItem(KEY, choice);
    set({ choice, theme: resolve(choice) });
  },
  setPlaying(playing) {
    set({ playing });
    if (!playing) get().systemChanged();
  },
  systemChanged() {
    const { choice, playing, theme } = get();
    if (choice !== "system" || playing) return;
    const next = systemTheme();
    if (next !== theme) set({ theme: next });
  },
}));

let watching = false;

/** Follows the computer's light or dark setting. Called once at start. */
export function watchSystemTheme(): void {
  if (watching) return;
  watching = true;
  globalThis.matchMedia?.("(prefers-color-scheme: light)").addEventListener?.("change", () => useTheme.getState().systemChanged());
}
