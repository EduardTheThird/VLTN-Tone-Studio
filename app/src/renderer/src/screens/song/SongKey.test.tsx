import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { SongKey, sectionKeyLines } from "./SongKey";
import type { SongAnalysis } from "@/song/analysis/song-analysis";
import { performanceKey, readSettings, writeSettings } from "@/song/performance/settings";
import { ANALYSIS_VERSION, songAudioId } from "@/song/analysis/song-analysis";
const workers: FakeWorker[] = [];
class FakeWorker {
  onmessage: ((event: MessageEvent) => void) | null = null;
  onerror: ((event: ErrorEvent) => void) | null = null;
  postMessage = vi.fn();
  terminate = vi.fn();
  constructor() {
    workers.push(this);
  }
  done(name = "C major") {
    this.onmessage?.({
      data: {
        id: this.postMessage.mock.calls.find(([message]) => message.kind === "key")![0].id,
        result: {
          estimate: { name, tonic: 0, mode: "major", confidence: "tentative", correlation: 0.7, margin: 0.04, alternatives: ["A minor", "G major"] },
          keySections: [],
        },
      },
    } as MessageEvent);
  }
}
const audio = { sampleRate: 44100, channels: [new Float32Array(100).fill(0.1)] };
beforeEach(() => {
  localStorage.clear();
  workers.length = 0;
  vi.stubGlobal("Worker", FakeWorker);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
it("analyses the preferred stem and shows its estimate, alternatives and display transposition", async () => {
  render(<SongKey stems={{ guitar: audio }} original={audio} storageKey="song" shift={2} />);
  expect(workers[0].postMessage).toHaveBeenCalledWith({ kind: "audio", index: 0, audio });
  expect(workers[0].postMessage).toHaveBeenCalledWith({ kind: "key", id: expect.any(Number), harmony: 0, input: { bass: null, chords: [], sections: [] } });
  await act(async () => workers[0].done());
  expect(screen.getByText("Song key: C major")).toBeTruthy();
  expect(screen.getByText(/Estimated C major from guitar/)).toBeTruthy();
  expect(screen.getByText(/Displayed chords: D major/)).toBeTruthy();
});
it("persists manual key through reopening and saved-song settings without changing chart or MIDI", async () => {
  const source = { name: "test.wav", audio },
    key = performanceKey(source);
  localStorage.setItem(key, "[00:01] {midi:pc 1 2}");
  const props = { stems: null, original: audio, storageKey: key };
  const view = render(<SongKey {...props} />);
  fireEvent.change(screen.getByLabelText("Song key override"), { target: { value: "E minor" } });
  await act(async () => workers[0].done());
  expect(screen.getByText("Song key: E minor")).toBeTruthy();
  const settings = readSettings(key);
  writeSettings("vltn.song:saved", settings);
  view.unmount();
  render(<SongKey {...props} storageKey="vltn.song:saved" />);
  expect((screen.getByLabelText("Song key override") as HTMLSelectElement).value).toBe("E minor");
  expect(localStorage.getItem(key)).toBe("[00:01] {midi:pc 1 2}");
});
it("rejects late results after the audio source changes and reports unavailable audio", async () => {
  const view = render(<SongKey stems={{ guitar: audio }} original={audio} storageKey="song" />);
  view.rerender(<SongKey stems={{ piano: audio }} original={audio} storageKey="song" />);
  expect(workers[0].terminate).toHaveBeenCalled();
  await act(async () => workers[0].done("G major"));
  expect(screen.queryByText("Song key: G major")).toBeNull();
  await act(async () => workers[1].done());
  expect(screen.getByText(/from piano/)).toBeTruthy();
  view.rerender(<SongKey stems={null} storageKey="song" />);
  expect(screen.getByText("Song key: Unknown")).toBeTruthy();
});

it("keeps the saved estimate while the same source is reanalysed or the worker fails", async () => {
  const estimate = { name: "C major", tonic: 0, mode: "major", confidence: "tentative", correlation: 0.7, margin: 0.04, alternatives: ["A minor"] };
  localStorage.setItem("song:options", JSON.stringify({ detectedKey: estimate, keyAudioSource: "guitar" }));
  render(<SongKey stems={{ guitar: audio }} original={audio} storageKey="song" />);
  expect(screen.getByText("Song key: C major")).toBeTruthy();
  expect(JSON.parse(localStorage.getItem("song:options")!).detectedKey.name).toBe("C major");
  await act(async () => workers[0].onerror?.(new ErrorEvent("error", { message: "Analysis failed" })));
  expect(screen.getByText("Song key: C major")).toBeTruthy();
  expect(screen.getByRole("alert")).toBeTruthy();
});

it("lists the sections in another key from the saved analysis of this audio", () => {
  const analysis = {
    audioId: songAudioId(audio, { guitar: audio }),
    version: ANALYSIS_VERSION,
    sections: [{ name: "Last chorus", start: 8, end: 16 }],
    keySections: [{ sectionId: "0", key: { name: "A major", tonic: 9, mode: "major", correlation: 0.8, margin: 0.2, confidence: "strong", alternatives: [] } }],
  };
  localStorage.setItem("song:options", JSON.stringify({ analysis }));
  render(<SongKey stems={{ guitar: audio }} original={audio} storageKey="song" />);
  expect(screen.getByText(/Section keys: Last chorus: A major/)).toBeTruthy();
});

it("names a modal flavour after the key, and leaves the key itself to the transposition", () => {
  const estimate = { name: "G major", tonic: 7, mode: "major", confidence: "strong", correlation: 0.8, margin: 0.2, alternatives: [], flavour: "mixolydian" };
  localStorage.setItem("song:options", JSON.stringify({ detectedKey: estimate, keyAudioSource: "guitar" }));
  render(<SongKey stems={{ guitar: audio }} original={audio} storageKey="song" shift={0} />);
  expect(screen.getByText("Song key: G major (Mixolydian)")).toBeTruthy();
});

it("leaves out the alternatives when the estimate has none", async () => {
  render(<SongKey stems={{ guitar: audio }} original={audio} storageKey="song" shift={0} />);
  await act(async () => {
    workers[0].onmessage?.({
      data: {
        id: workers[0].postMessage.mock.calls.find(([message]) => message.kind === "key")![0].id,
        result: {
          estimate: { name: "A major", tonic: 9, mode: "major", confidence: "strong", correlation: 0.8, margin: 0.2, alternatives: [] },
          keySections: [],
        },
      },
    } as MessageEvent);
  });
  expect(screen.getByRole("status").textContent).toBe("Estimated A major from guitar · clearer match");
});

it("names the keys of the detected sections after the song's own sections and drops the song's key", () => {
  const saved = {
    audioId: "x",
    version: 1,
    sections: [
      { start: 0, end: 20, name: "Section 1" },
      { start: 60, end: 100, name: "Section 2" },
      { start: 100, end: 140, name: "Section 3" },
    ],
    keySections: [
      { sectionId: "0", key: { name: "D major" } },
      { sectionId: "1", key: { name: "D major" } },
      { sectionId: "2", key: { name: "G major" } },
    ],
  } as unknown as SongAnalysis;
  const own = [
    { id: "a", name: "Intro", start: 0, end: 30, mode: "continue" as const },
    { id: "b", name: "Bridge 1", start: 50, end: 105, mode: "continue" as const },
    { id: "c", name: "Chorus 3", start: 105, end: 200, mode: "continue" as const },
  ];
  expect(sectionKeyLines(saved, own, "G major")).toEqual(["Intro: D major", "Bridge 1: D major"]);
  expect(sectionKeyLines(saved, own, undefined)).toHaveLength(3);
  expect(sectionKeyLines(null, own, "G major")).toEqual([]);
});

it("keeps a confirmed estimate and reports a different later reading instead of replacing it", async () => {
  const view = render(<SongKey stems={{ guitar: audio }} original={audio} storageKey="song" />);
  await act(async () => workers[0].done("A major"));
  fireEvent.click(screen.getByRole("button", { name: "Keep this key" }));
  expect((screen.getByLabelText("Song key override") as HTMLSelectElement).value).toBe("A major");
  expect(screen.queryByRole("button", { name: "Keep this key" })).toBeNull();
  view.rerender(<SongKey stems={{ piano: audio }} original={audio} storageKey="song" />);
  await act(async () => workers[1].done("F# minor"));
  expect(screen.getByText("Song key: A major")).toBeTruthy();
  expect(screen.getByText(/Analysis now reads F# minor/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Use it" }));
  expect(screen.getByText("Song key: F# minor")).toBeTruthy();
});

it("marks the song as having no clear third, names the key by its tonic, saves the mark and reports it", async () => {
  const onNoThird = vi.fn();
  const view = render(<SongKey stems={{ guitar: audio }} original={audio} storageKey="song" shift={2} onNoThird={onNoThird} />);
  await act(async () => workers[0].done());
  expect(onNoThird).toHaveBeenLastCalledWith(false);
  fireEvent.click(screen.getByRole("checkbox", { name: "No clear third" }));
  expect(screen.getByText("Song key: C, no clear third")).toBeTruthy();
  expect(screen.getByText(/Displayed chords: D, no clear third/)).toBeTruthy();
  expect(onNoThird).toHaveBeenLastCalledWith(true);
  expect(JSON.parse(localStorage.getItem("song:options") ?? "{}").keyThird).toBe("none");
  view.unmount();
  render(<SongKey stems={{ guitar: audio }} original={audio} storageKey="song" />);
  expect((screen.getByRole("checkbox", { name: "No clear third" }) as HTMLInputElement).checked).toBe(true);
  fireEvent.click(screen.getByRole("checkbox", { name: "No clear third" }));
  expect(JSON.parse(localStorage.getItem("song:options") ?? "{}").keyThird).toBeUndefined();
});

it("says when the analysis could not tell a major third from a minor one", async () => {
  render(<SongKey stems={{ guitar: audio }} original={audio} storageKey="song" />);
  await act(async () => {
    const worker = workers[0];
    worker.onmessage?.({
      data: {
        id: worker.postMessage.mock.calls.find(([message]) => message.kind === "key")![0].id,
        result: {
          estimate: { name: "F# minor", tonic: 6, mode: "minor", confidence: "tentative", correlation: 0.6, margin: 0.02, alternatives: ["F# major", "A major"] },
          keySections: [],
        },
      },
    } as MessageEvent);
  });
  expect(screen.getByText(/could not tell whether the third is major or minor/)).toBeTruthy();
  fireEvent.click(screen.getByRole("checkbox", { name: "No clear third" }));
  expect(screen.queryByText(/could not tell whether the third/)).toBeNull();
  expect(screen.getByText("Song key: F#, no clear third")).toBeTruthy();
});
