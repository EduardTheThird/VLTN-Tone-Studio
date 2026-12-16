import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { LyricsTrack } from "./LyricsTrack";
import { useLyricsJobs, cancelLyrics, migrateLyricsJob } from "@/song/performance/lyrics-jobs";
import { clearSettingsCache, setSetting } from "@/song/performance/settings";
import { setClockPosition } from "@/song/performance/playback-clock";

const saveSettings = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));
vi.mock("@/host", () => ({ host: { song: { saveFiles: vi.fn(), library: { updateSettings: saveSettings } } } }));
class FakeWorker {
  static current: FakeWorker;
  onmessage?: (e: { data: unknown }) => void;
  onerror?: (e: { message: string }) => void;
  terminate = vi.fn();
  postMessage = vi.fn();
  constructor() {
    FakeWorker.current = this;
  }
}
const audio = { sampleRate: 16000, channels: [new Float32Array(16000).fill(0.2)] };
// Eight seconds of voice-level tone, so the singing detector finds a window to transcribe.
const voice = Float32Array.from({ length: 16000 * 8 }, (_, i) => 0.3 * Math.sin(i / 3));
beforeEach(() => {
  saveSettings.mockClear();
  for (const key of Object.keys(useLyricsJobs.getState().jobs)) cancelLyrics(key);
  useLyricsJobs.setState({ jobs: {} });
  FakeWorker.current = undefined!;
  localStorage.clear();
  clearSettingsCache();
  vi.stubGlobal("Worker", FakeWorker);
  vi.stubGlobal(
    "OfflineAudioContext",
    class {
      destination = {};
      createBuffer() {
        return { copyToChannel() {} };
      }
      createBufferSource() {
        return { buffer: null, connect() {}, start() {} };
      }
      async startRendering() {
        return { getChannelData: () => voice };
      }
    },
  );
  HTMLElement.prototype.scrollIntoView = vi.fn();
});
afterEach(() => {
  cleanup();
  setClockPosition(0);
  vi.unstubAllGlobals();
});

it("persists timed transcription separately from charts and follows playback", async () => {
  localStorage.setItem("song", "[00:00] [C] {midi:pc 1 0}");
  render(<LyricsTrack audio={audio} storageKey="song" />);
  fireEvent.click(screen.getByText("Generate lyrics from vocals (Best)"));
  await waitFor(() => expect(FakeWorker.current?.postMessage).toHaveBeenCalled());
  await act(async () =>
    FakeWorker.current.onmessage?.({
      data: {
        words: [
          { text: " First", start: 0, end: 0.4 },
          { text: " Second", start: 2, end: 2.4 },
        ],
      },
    }),
  );
  expect(localStorage.getItem("song:lyrics")).toBe("[00:00.00] First\n[00:02.00] Second");
  expect(localStorage.getItem("song")).toBe("[00:00] [C] {midi:pc 1 0}");
  act(() => setClockPosition(2.1));
  expect(screen.getByText("Second").className).toContain("font-bold");
  expect(FakeWorker.current.terminate).toHaveBeenCalled();
});

it("cancels work and ignores late results without replacing saved lyrics", async () => {
  localStorage.setItem("song:lyrics", "[00:00.00] Existing");
  render(<LyricsTrack audio={audio} storageKey="song" />);
  fireEvent.click(screen.getByText("Transcribe again (Best)"));
  fireEvent.click(screen.getByText("Replace lyrics"));
  await waitFor(() => expect(FakeWorker.current?.postMessage).toHaveBeenCalled());
  fireEvent.click(screen.getByText("Cancel transcription"));
  await act(async () => FakeWorker.current.onmessage?.({ data: { words: [{ text: " Late", start: 0, end: 0 }] } }));
  expect(FakeWorker.current.terminate).toHaveBeenCalled();
  expect(localStorage.getItem("song:lyrics")).toBe("[00:00.00] Existing");
});

it("passes an explicit language to the local worker and retains other song options", async () => {
  localStorage.setItem("song:lyrics", "[00:00.00] Existing");
  localStorage.setItem("song:options", JSON.stringify({ shift: 3 }));
  render(<LyricsTrack audio={audio} storageKey="song" />);
  fireEvent.change(screen.getByLabelText("Lyrics language"), { target: { value: "afrikaans" } });
  fireEvent.click(screen.getByText("Transcribe again (Best)"));
  fireEvent.click(screen.getByText("Replace lyrics"));
  await waitFor(() => expect(FakeWorker.current?.postMessage).toHaveBeenCalled());
  expect(FakeWorker.current.postMessage.mock.calls[0][0].options.language).toBe("afrikaans");
  expect(JSON.parse(localStorage.getItem("song:options")!)).toEqual({ shift: 3, lyricsLanguage: "afrikaans" });
});

it("asks before replacing lyrics from before 0.9.2, and keeps them when the performer says so", async () => {
  localStorage.setItem("song:lyrics", "[00:00.00] Made earlier");
  render(<LyricsTrack audio={audio} storageKey="song" />);
  fireEvent.click(screen.getByText("Transcribe again (Best)"));
  expect(screen.getByText("Replace these lyrics? You can restore them afterwards.")).toBeTruthy();
  fireEvent.click(screen.getByText("Keep them"));
  expect(screen.queryByText("Replace these lyrics? You can restore them afterwards.")).toBeNull();
  expect(localStorage.getItem("song:lyrics")).toBe("[00:00.00] Made earlier");
});

it("starts only when asked, and keeps working when the tab is closed", async () => {
  const view = render(<LyricsTrack audio={audio} storageKey="song" />);
  // The run after a split makes lyrics; the panel waits for the performer, so opening it starts nothing.
  expect(FakeWorker.current).toBeUndefined();
  fireEvent.click(screen.getByText(/Generate lyrics from vocals/));
  await waitFor(() => expect(FakeWorker.current?.postMessage).toHaveBeenCalled());
  view.unmount();
  expect(FakeWorker.current.terminate).not.toHaveBeenCalled();
  await act(async () => FakeWorker.current.onmessage?.({ data: { words: [{ text: " Completed in background", start: 0, end: 0 }] } }));
  render(<LyricsTrack audio={audio} storageKey="song" />);
  expect(screen.getByText("Completed in background")).toBeTruthy();
  expect(localStorage.getItem("song:lyrics")).toContain("Completed in background");
});

it("keeps edited lyrics when returning to the tab", async () => {
  const view = render(<LyricsTrack audio={audio} storageKey="song" />);
  fireEvent.click(screen.getByText(/Generate lyrics from vocals/));
  await waitFor(() => expect(FakeWorker.current?.postMessage).toHaveBeenCalled());
  await act(async () => FakeWorker.current.onmessage?.({ data: { words: [{ text: " Draft", start: 0, end: 0 }] } }));
  fireEvent.change(screen.getByLabelText("Lyrics text track editor"), { target: { value: "[00:00.00] Corrected words" } });
  view.unmount();
  render(<LyricsTrack audio={audio} storageKey="song" />);
  expect(screen.getByText("Corrected words")).toBeTruthy();
});

it("keeps a running job when a song is saved to the library and persists the finished lyrics", async () => {
  const view = render(<LyricsTrack audio={audio} storageKey="file" />);
  fireEvent.click(screen.getByText(/Generate lyrics from vocals/));
  await waitFor(() => expect(FakeWorker.current?.postMessage).toHaveBeenCalled());
  setSetting("vltn.song:saved", "", "[00:00] [C]");
  act(() => migrateLyricsJob("file", "vltn.song:saved"));
  view.unmount();
  await act(async () => FakeWorker.current.onmessage?.({ data: { words: [{ text: " Saved words", start: 0, end: 0 }] } }));
  expect(saveSettings).toHaveBeenCalledWith("saved", expect.objectContaining({ "": "[00:00] [C]", ":lyrics": "[00:00.00] Saved words" }));
  render(<LyricsTrack audio={audio} storageKey="vltn.song:saved" />);
  expect(screen.getByText("Saved words")).toBeTruthy();
});

it("times pasted lyrics from the heard word timings and keeps the typed words", async () => {
  localStorage.setItem("song:lyrics", "[00:00.00] Old");
  render(<LyricsTrack audio={audio} storageKey="song" />);
  expect((screen.getByRole("button", { name: "Time pasted lyrics" }) as HTMLButtonElement).disabled).toBe(true);
  fireEvent.change(screen.getByLabelText("Pasted lyrics"), { target: { value: "Hold on\nI'm coming" } });
  fireEvent.click(screen.getByRole("button", { name: "Time pasted lyrics" }));
  await waitFor(() => expect(FakeWorker.current?.postMessage).toHaveBeenCalled());
  expect(FakeWorker.current.postMessage.mock.calls[0][0].pieces.length).toBeGreaterThan(0);
  const transcriber = FakeWorker.current;
  await act(async () =>
    transcriber.onmessage?.({
      data: {
        words: [
          { text: " hold", start: 2, end: 2.4 },
          { text: " on", start: 2.5, end: 2.8 },
          { text: " im", start: 6, end: 6.2 },
          { text: " coming", start: 6.3, end: 6.9 },
        ],
      },
    }),
  );
  // The aligner runs next; here it cannot, so the heard words' times are kept and the status says why.
  await waitFor(() => expect(FakeWorker.current).not.toBe(transcriber));
  await act(async () => FakeWorker.current.onmessage?.({ data: { error: "offline" } }));
  await waitFor(() => expect(localStorage.getItem("song:lyrics")).toBe("[00:02.00] Hold on\n[00:06.00] I'm coming"));
  expect(screen.getByText(/The aligner did not run \(offline\)/)).toBeTruthy();
  // Both lines were timed from the transcript, so both are marked for a listen.
  await waitFor(() => expect(JSON.parse(localStorage.getItem("song:options") ?? "{}").lyricTimings).toEqual({ "[00:02.00] Hold on": "heard", "[00:06.00] I'm coming": "heard" }));
  expect(screen.getByText(/2 lines to check/)).toBeTruthy();
});

it("marks the lines to check, counts them, and clears a mark when checked or when the line is edited", async () => {
  const chart = "[00:01.00] Placed by sound\n[00:05.50] Sits between\n[00:09.00] From the transcript";
  setSetting("song", ":lyrics", chart);
  setSetting(
    "song",
    ":options",
    JSON.stringify({
      chartSource: "aligned",
      lyricTimings: { "[00:01.00] Placed by sound": "aligned", "[00:05.50] Sits between": "estimated", "[00:09.00] From the transcript": "heard" },
    }),
  );
  render(<LyricsTrack audio={audio} storageKey="song" />);
  expect(screen.getByText(/2 lines to check/)).toBeTruthy();
  expect(screen.getByText("check")).toBeTruthy();
  expect(screen.getByText("transcript")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Mark “Placed by sound” checked" })).toBeNull();

  fireEvent.click(screen.getByRole("button", { name: "Mark “Sits between” checked" }));
  expect(screen.queryByText("check")).toBeNull();
  expect(screen.getByText(/1 line to check/)).toBeTruthy();

  fireEvent.change(screen.getByLabelText("Lyrics text track editor"), { target: { value: chart.replace("[00:09.00] From", "[00:09.40] From") } });
  await waitFor(() => expect(screen.queryByText("transcript")).toBeNull());
  expect(screen.queryByText(/to check/)).toBeNull();
});

it("marks a line the recording seems to leave out, and counts it as one to check", () => {
  setSetting("song", ":lyrics", "[00:01.00] First line\n[00:04.00] Left out\n[00:06.00] Last line");
  setSetting(
    "song",
    ":options",
    JSON.stringify({
      chartSource: "aligned",
      lyricTimings: { "[00:01.00] First line": "aligned", "[00:04.00] Left out": "not-sung", "[00:06.00] Last line": "aligned" },
    }),
  );
  render(<LyricsTrack audio={audio} storageKey="song" />);
  expect(screen.getByText(/1 line to check/)).toBeTruthy();
  expect(screen.getByText("not sung")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Mark “Left out” checked" }));
  expect(screen.queryByText("not sung")).toBeNull();
});

it("marks one occurrence of a repeated line skipped on this take, shows the stage the rest, and keeps the line in the lyrics (spec 240)", async () => {
  const chart = "[00:30.00] Hold me now\n[00:40.00] Once only\n[01:30.00] Hold me now";
  setSetting("song", ":lyrics", chart);
  setSetting("song", ":options", JSON.stringify({ chartSource: "aligned" }));
  const onShown = vi.fn();
  render(<LyricsTrack audio={audio} storageKey="song" onShownChange={onShown} />);
  await waitFor(() => expect(onShown).toHaveBeenLastCalledWith(chart, chart));
  // Only the repeated line asks, once for each place it is sung.
  expect(screen.getAllByRole("button", { name: "“Hold me now” is skipped on this take" })).toHaveLength(2);
  expect(screen.queryByRole("button", { name: "“Once only” is skipped on this take" })).toBeNull();

  fireEvent.click(screen.getAllByRole("button", { name: "“Hold me now” is skipped on this take" })[1]);
  await waitFor(() => expect(onShown).toHaveBeenLastCalledWith("[00:30.00] Hold me now\n[00:40.00] Once only", chart));
  expect(screen.getByText("skipped on this take")).toBeTruthy();
  expect((screen.getByLabelText("Lyrics text track editor", { selector: "textarea" }) as HTMLTextAreaElement).value).toBe(chart);

  fireEvent.click(screen.getByRole("button", { name: "“Hold me now” is sung here" }));
  await waitFor(() => expect(onShown).toHaveBeenLastCalledWith(chart, chart));
  expect(screen.getByText("sung here")).toBeTruthy();
  expect(JSON.parse(localStorage.getItem("song:options") ?? "{}").lyricTakes).toEqual({ "[01:30.00] Hold me now": "sung" });
});

it("offers to mark a line the recording seems to leave out as skipped on this take", () => {
  setSetting("song", ":lyrics", "[00:01.00] First line\n[00:04.00] Left out\n[00:06.00] Last line");
  setSetting("song", ":options", JSON.stringify({ chartSource: "aligned", lyricTimings: { "[00:04.00] Left out": "not-sung" } }));
  render(<LyricsTrack audio={audio} storageKey="song" />);
  fireEvent.click(screen.getByRole("button", { name: "“Left out” is skipped on this take" }));
  expect(screen.queryByText("not sung")).toBeNull();
  expect(screen.getByText("skipped on this take")).toBeTruthy();
  expect(screen.queryByText(/to check/)).toBeNull();
});
