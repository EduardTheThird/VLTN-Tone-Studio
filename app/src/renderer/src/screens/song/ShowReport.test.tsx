import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { recordShow, recordShowSong, resetShowLogForTests, saveShowLog, showLogData } from "@/song/performance/show-log-store";
import { ShowReport } from "./ShowReport";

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

const open = () => {
  const details = screen.getByRole("group", { name: "Show report" }) as HTMLDetailsElement;
  act(() => {
    details.open = true;
    fireEvent(details, new Event("toggle"));
  });
};

it("previews the report, leaves out a field the performer unticks, and saves exactly what was shown", () => {
  recordShowSong("song-1");
  recordShow("action", { action: "song.next" });
  recordShow("mark");
  render(<ShowReport />);
  expect(screen.getByText("Show report: 3 events, 1 mark")).toBeTruthy();
  open();
  const preview = () => screen.getByLabelText("Show report preview").textContent ?? "";
  expect(preview()).toContain("Action: Next song");
  fireEvent.click(screen.getByRole("checkbox", { name: "Actions run from keys and MIDI" }));
  expect(preview()).not.toContain("Action:");
  expect(preview()).toContain("Left out: actions.");
  fireEvent.click(screen.getByRole("button", { name: "Save report" }));
  expect(download).toHaveBeenCalledTimes(1);
  expect(download.mock.calls[0][1]).toBe("txt");
  expect(download.mock.calls[0][2]).toBe(preview());
});

it("follows the log while it is open", () => {
  render(<ShowReport />);
  open();
  act(() => recordShow("mark"));
  expect(screen.getByLabelText("Show report preview").textContent).toContain("Moment marked");
});

it("clears the log only on the second press", () => {
  recordShow("mark");
  render(<ShowReport />);
  open();
  fireEvent.click(screen.getByRole("button", { name: "Clear log" }));
  expect(showLogData().events).toHaveLength(1);
  fireEvent.click(screen.getByRole("button", { name: "Keep it" }));
  fireEvent.click(screen.getByRole("button", { name: "Clear log" }));
  fireEvent.click(screen.getByRole("button", { name: "Clear the log" }));
  expect(showLogData().events).toHaveLength(0);
  expect(screen.getByText("Show report: 0 events, 0 marks")).toBeTruthy();
});

it("warns when the log can't be kept on this computer", () => {
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new Error("full");
  });
  render(<ShowReport />);
  act(() => saveShowLog());
  expect(screen.getByRole("alert").textContent).toContain("only kept until the app closes");
  vi.restoreAllMocks();
});
