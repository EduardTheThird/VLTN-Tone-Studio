import { afterEach, beforeEach, expect, it, vi } from "vitest";

let light = false;
beforeEach(() => {
  light = false;
  localStorage.clear();
  vi.resetModules();
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: query.includes("light") && light, addEventListener: vi.fn() }));
});
afterEach(() => vi.unstubAllGlobals());

it("starts dark, and keeps an explicit choice across a restart", async () => {
  const { useTheme } = await import("./theme");
  expect(useTheme.getState()).toMatchObject({ choice: "dark", theme: "dark" });
  useTheme.getState().choose("daylight");
  vi.resetModules();
  const again = await import("./theme");
  expect(again.useTheme.getState()).toMatchObject({ choice: "daylight", theme: "daylight" });
});

it("follows the computer, but never switches while a song plays", async () => {
  const { useTheme } = await import("./theme");
  useTheme.getState().choose("system");
  useTheme.getState().setPlaying(true);
  light = true;
  useTheme.getState().systemChanged();
  expect(useTheme.getState().theme).toBe("dark");
  useTheme.getState().setPlaying(false);
  expect(useTheme.getState().theme).toBe("daylight");
});

it("applies an explicit choice at once, even while playing", async () => {
  const { useTheme } = await import("./theme");
  useTheme.getState().setPlaying(true);
  useTheme.getState().choose("daylight");
  expect(useTheme.getState().theme).toBe("daylight");
});
