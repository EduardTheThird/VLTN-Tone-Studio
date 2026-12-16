import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { recordShow, recordShowSong, resetShowLogForTests } from "@/song/performance/show-log-store";
import { RunSheet } from "./RunSheet";

const download = vi.hoisted(() => vi.fn());
vi.mock("@/lib/download-text", () => ({ downloadText: download }));
vi.mock("@/app/notify", () => ({ showToast: vi.fn() }));

beforeEach(() => {
  localStorage.clear();
  resetShowLogForTests();
  download.mockReset();
});

afterEach(() => {
  cleanup();
  resetShowLogForTests();
});

it("stays incomplete until the performer gives the evidence and marks each song, then saves the sheet as shown", () => {
  recordShow("start", { build: "0.9.70" });
  recordShowSong("song-1");
  recordShow("play");
  recordShow("stop");
  render(<RunSheet />);
  fireEvent.change(screen.getByRole("spinbutton"), { target: { value: "1" } });
  expect(screen.getByRole("status").textContent).toContain("Incomplete");
  fireEvent.change(screen.getByRole("combobox", { name: "This run used" }), { target: { value: "audio" } });
  expect(screen.getByRole("status").textContent).toContain("Incomplete");
  fireEvent.change(screen.getByRole("combobox", { name: "What you heard in song 1" }), { target: { value: "clean" } });
  expect(screen.getByRole("status").textContent).toContain("Pass");
  const preview = screen.getByLabelText("Release run sheet preview").textContent ?? "";
  expect(preview).toContain("Result: PASS");
  expect(preview).toContain("does not stand for the real pedal");
  fireEvent.click(screen.getByRole("button", { name: "Save run sheet" }));
  expect(download).toHaveBeenCalledWith(expect.stringMatching(/^release-run-\d{4}-\d{2}-\d{2}$/), "txt", preview);
});

it("follows the log as songs load and fails on a fault", () => {
  recordShow("start");
  render(<RunSheet />);
  expect(screen.getByText("No songs loaded since the app started.")).toBeTruthy();
  act(() => {
    recordShowSong("song-1");
    recordShow("play");
    recordShow("midi-fault", { count: 2 });
    recordShow("stop");
  });
  expect(screen.getByRole("status").textContent).toContain("Fail");
  expect(screen.getByRole("status").textContent).toContain("2 MIDI sends failed");
});

it("keeps the performer's choices for the run when the report is closed and opened again, and starts empty for a new run", () => {
  let now = 1_000_000;
  const clock = vi.spyOn(Date, "now").mockImplementation(() => now);
  resetShowLogForTests();
  recordShow("start");
  recordShowSong("song-1");
  recordShow("play");
  recordShow("stop");
  const first = render(<RunSheet />);
  fireEvent.change(screen.getByRole("spinbutton"), { target: { value: "1" } });
  fireEvent.change(screen.getByRole("combobox", { name: "This run used" }), { target: { value: "pedal" } });
  fireEvent.change(screen.getByRole("combobox", { name: "What you heard in song 1" }), { target: { value: "clean" } });
  first.unmount();
  render(<RunSheet />);
  expect(screen.getByRole("status").textContent).toContain("Pass");
  expect((screen.getByRole("combobox", { name: "This run used" }) as HTMLSelectElement).value).toBe("pedal");
  cleanup();
  now += 5_000;
  recordShow("start");
  recordShowSong("song-2");
  render(<RunSheet />);
  expect((screen.getByRole("combobox", { name: "This run used" }) as HTMLSelectElement).value).toBe("");
  expect((screen.getByRole("spinbutton") as HTMLInputElement).value).toBe("6");
  clock.mockRestore();
});
