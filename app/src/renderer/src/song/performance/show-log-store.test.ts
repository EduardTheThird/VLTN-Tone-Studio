import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createStore } from "zustand/vanilla";
import { useMidiDiagnostics } from "./midi-diagnostics";
import { parseShowLog } from "./show-log";
import {
  clearShowLog,
  markShowMoment,
  MIDI_GATHER_MS,
  observeShowSession,
  recordShow,
  recordShowAction,
  recordShowSong,
  resetShowLogForTests,
  SAVE_DELAY_MS,
  saveShowLog,
  SHOW_LOG_KEY,
  showLogData,
  useShowLog,
  watchShowLog,
} from "./show-log-store";

vi.mock("@/app/notify", () => ({ showToast: vi.fn() }));

const kinds = () => showLogData().events.map((e) => e.kind);

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  resetShowLogForTests();
  useMidiDiagnostics.getState().reset();
});

afterEach(() => {
  resetShowLogForTests();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("the running show log", () => {
  it("starts with the build and writes to storage only after a pause, not on each event", () => {
    const setItem = vi.spyOn(Storage.prototype, "setItem");
    watchShowLog("0.9.70");
    recordShow("play");
    recordShow("stop");
    expect(setItem).not.toHaveBeenCalled();
    vi.advanceTimersByTime(SAVE_DELAY_MS);
    expect(setItem).toHaveBeenCalledTimes(1);
    expect(parseShowLog(localStorage.getItem(SHOW_LOG_KEY))?.events.map((e) => e.kind)).toEqual(["start", "play", "stop"]);
    expect(showLogData().events[0].build).toBe("0.9.70");
  });

  it("starts without a build when the version can't be read, as when offline in a browser", () => {
    watchShowLog();
    expect(showLogData().events).toEqual([{ t: 0, kind: "start" }]);
  });

  it("carries on a log left by a crash, so the moments before it stay", () => {
    watchShowLog("1");
    markShowMoment();
    saveShowLog();
    resetShowLogForTests();
    watchShowLog("1");
    expect(kinds()).toEqual(["start", "mark", "restored", "start"]);
  });

  it("keeps the log in memory and notes it once when storage is full", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError");
    });
    watchShowLog("1");
    recordShow("play");
    saveShowLog();
    saveShowLog();
    expect(useShowLog.getState().saveFailed).toBe(true);
    expect(kinds()).toEqual(["start", "play", "save-failed"]);
    vi.restoreAllMocks();
    saveShowLog();
    expect(useShowLog.getState().saveFailed).toBe(false);
  });

  it("names songs by alias, notes actions with whether they applied, and leaves the mark to itself", () => {
    recordShowSong("song-id-123");
    recordShowSong(undefined);
    recordShowAction("song.next", undefined);
    recordShowAction("section.jump", "No section is playing.");
    recordShowAction("show.mark", undefined);
    markShowMoment();
    expect(showLogData().events.map(({ t: _, ...e }) => e)).toEqual([
      { kind: "song", song: expect.stringMatching(/^S[0-9a-z]{6}$/) },
      { kind: "action", action: "song.next", applied: true },
      { kind: "action", action: "section.jump", applied: false },
      { kind: "mark" },
    ]);
    expect(JSON.stringify(showLogData())).not.toContain("song-id-123");
    expect(useShowLog.getState()).toMatchObject({ events: 4, marks: 1 });
  });

  it("follows a session's transport and connection changes, and stops when told", () => {
    const store = createStore(() => ({ playing: false, armedOutput: null as object | null, mainLost: null as string | null, slept: null as object | null, reconnected: null as object | null }));
    const stop = observeShowSession(store as never);
    store.setState({ playing: true, armedOutput: {} });
    store.setState({ mainLost: "Speakers" });
    store.setState({ mainLost: null, slept: {} });
    store.setState({ reconnected: {}, playing: false });
    store.setState({ slept: null });
    store.setState({ slept: { cause: "audio" } });
    stop();
    store.setState({ playing: true });
    expect(kinds()).toEqual(["play", "armed", "main-lost", "main-back", "slept", "stop", "reconnected", "audio-stopped"]);
    expect(JSON.stringify(showLogData())).not.toContain("Speakers");
  });

  it("notes the play of a song that was already running when its session started, as after a join without a gap", () => {
    const playing = createStore(() => ({ playing: true, armedOutput: null, mainLost: null, slept: null, reconnected: null }));
    observeShowSession(playing as never)();
    expect(kinds()).toEqual(["play"]);
  });

  it("gathers a run of late, dropped and failed MIDI commands into one event each", () => {
    watchShowLog("1");
    const midi = useMidiDiagnostics.getState();
    for (let i = 0; i < 50; i++) midi.record({ label: "Cue", intended: 0, queued: 0, lateMs: 8 + i, bytes: [192, 1] });
    midi.drop([{ label: "Cue", intended: 0, queued: 0, lateMs: 300, bytes: [192, 2] }]);
    midi.fault("Port \\\\server\\share lost");
    midi.resync();
    vi.advanceTimersByTime(MIDI_GATHER_MS);
    const events = showLogData().events;
    expect(events.map((e) => e.kind)).toEqual(["start", "midi-resync", "midi-late", "midi-dropped", "midi-fault"]);
    expect(events.find((e) => e.kind === "midi-late")).toMatchObject({ count: 50, ms: 57 });
    expect(JSON.stringify(events)).not.toContain("server");
  });

  it("clears to a new log with a new salt", () => {
    recordShowSong("a");
    const before = showLogData().salt;
    clearShowLog();
    expect(showLogData().events).toEqual([]);
    expect(showLogData().salt).not.toBe(before);
    expect(parseShowLog(localStorage.getItem(SHOW_LOG_KEY))?.events).toEqual([]);
  });
});
