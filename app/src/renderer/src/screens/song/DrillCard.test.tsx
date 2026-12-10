import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useSongLibrary } from "@/song/library";
import { useDrill } from "@/song/performance/drill";
import { DrillCard } from "./DrillCard";

afterEach(() => {
  cleanup();
  useDrill.setState({ on: false });
  useSongLibrary.setState({ playlistPlaying: false });
});

it("offers the staged faults only while the drill is on", () => {
  const stageFault = vi.fn(() => true);
  render(<DrillCard session={{ stageFault }} />);
  expect(screen.queryByRole("button", { name: "Lose the Main output" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Start drill" }));
  fireEvent.click(screen.getByRole("button", { name: "Lose the Main output" }));
  expect(stageFault).toHaveBeenCalledWith("main");
  expect(screen.getByRole("status").textContent).toBe("Staged: lose the main output.");
  fireEvent.click(screen.getByRole("button", { name: "End drill" }));
  expect(useDrill.getState().on).toBe(false);
});

it("won't start a drill while a set plays", () => {
  useSongLibrary.setState({ playlistPlaying: true });
  render(<DrillCard session={{ stageFault: vi.fn() }} />);
  fireEvent.click(screen.getByRole("button", { name: "Start drill" }));
  expect(useDrill.getState().on).toBe(false);
  expect(screen.getByRole("status").textContent).toBe("Stop the set before starting a drill.");
});
