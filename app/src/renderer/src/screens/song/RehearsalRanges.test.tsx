import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createStore } from "zustand/vanilla";
import { clearSettingsCache, readOptions } from "@/song/performance/settings";
import { resetMarkedMomentsForTests, useMarkedMoments } from "@/song/performance/marked-moments";
import type { PerformanceSession } from "@/song/performance/session";
import { RehearsalRanges } from "./RehearsalRanges";

const KEY = "rehearsal-test-song";

function fakeSession(window: { start: number; end: number } | null = { start: 6, end: 16 }) {
  const store = createStore(() => ({ player: { length: 60 }, playing: false, starting: false, playlistPlaying: false, rehearsal: false }));
  return {
    store,
    barWindowAt: vi.fn(() => window),
    enterRehearsal: vi.fn(async () => true),
    exitRehearsal: vi.fn(async () => {}),
  } as unknown as PerformanceSession & { barWindowAt: ReturnType<typeof vi.fn>; enterRehearsal: ReturnType<typeof vi.fn> };
}
const saved = () => (readOptions<Record<string, unknown>>(KEY, {}).rehearsalRanges ?? []) as { name: string; start: number; end: number }[];

beforeEach(() => {
  localStorage.clear();
  clearSettingsCache();
  resetMarkedMomentsForTests();
});
afterEach(cleanup);

describe("RehearsalRanges marked moments (spec 236)", () => {
  it("lists no marks when the song has none", () => {
    render(<RehearsalRanges session={fakeSession()} songKey={KEY} stage={false} />);
    expect(screen.queryByLabelText("Marked moments")).toBeNull();
  });

  it("turns a mark into a range two bars either side, selected but not looping", () => {
    useMarkedMoments.getState().mark(KEY, 10.3, Date.UTC(2026, 11, 16, 20));
    useMarkedMoments.getState().mark("another-song", 4);
    const session = fakeSession();
    render(<RehearsalRanges session={session} songKey={KEY} stage={false} />);
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
    fireEvent.click(screen.getByLabelText("Save a range around 0:10.3"));
    expect(session.barWindowAt).toHaveBeenCalledWith(10.3);
    expect(saved()).toMatchObject([{ name: "Mark at 0:10.3", start: 6, end: 16 }]);
    expect(screen.getByRole("status").textContent).toContain("two bars before the mark to two bars after");
    expect((screen.getByLabelText("Saved rehearsal range") as HTMLSelectElement).selectedOptions[0].textContent).toContain("Mark at 0:10.3");
    expect(session.enterRehearsal).not.toHaveBeenCalled();
  });

  it("names a second range from the same mark apart from the first", () => {
    useMarkedMoments.getState().mark(KEY, 10.3);
    render(<RehearsalRanges session={fakeSession()} songKey={KEY} stage={false} />);
    fireEvent.click(screen.getByLabelText("Save a range around 0:10.3"));
    fireEvent.click(screen.getByLabelText("Save a range around 0:10.3"));
    expect(saved().map((r) => r.name)).toEqual(["Mark at 0:10.3", "Mark at 0:10.3 (2)"]);
  });

  it("says so when the song has no bars to count", () => {
    useMarkedMoments.getState().mark(KEY, 10.3);
    render(<RehearsalRanges session={fakeSession(null)} songKey={KEY} stage={false} />);
    fireEvent.click(screen.getByLabelText("Save a range around 0:10.3"));
    expect(saved()).toEqual([]);
    expect(screen.getByRole("status").textContent).toContain("no bars to count");
  });

  it("forgets a mark, and shows one marked while the screen is open", () => {
    render(<RehearsalRanges session={fakeSession()} songKey={KEY} stage={false} />);
    act(() => useMarkedMoments.getState().mark(KEY, 30));
    expect(screen.getByText(/Marked at 0:30.0/)).toBeTruthy();
    fireEvent.click(screen.getByLabelText("Forget the mark at 0:30.0"));
    expect(screen.queryByLabelText("Marked moments")).toBeNull();
  });
});
