import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { LibrarySong, Playlist } from "@shared/song-library";
import type { EmergencyOptions } from "@/song/performance/emergency-export";
import { EmergencyTracks } from "./EmergencyTracks";

const make = vi.hoisted(() => vi.fn());
vi.mock("@/song/performance/emergency-export", () => ({ makeEmergencyTracks: make }));

const songs = [{ id: "a", title: "Insomnia" }] as unknown as LibrarySong[];
const playlist: Playlist = { id: "p", name: "Gig", songs: ["a"] };

afterEach(() => {
  cleanup();
  make.mockReset();
});

it("shows each song as it is made and where the folder went", async () => {
  let finish: (where: string) => void = () => {};
  make.mockImplementation((_p: Playlist, _s: LibrarySong[], options: EmergencyOptions) => {
    options.onProgress?.({ done: 0, total: 1, title: "Insomnia" });
    return new Promise((resolve) => (finish = resolve));
  });
  render(<EmergencyTracks playlist={playlist} songs={songs} />);
  fireEvent.click(screen.getByRole("button", { name: "Make emergency tracks" }));
  expect(screen.getByRole("status").textContent).toBe("Making 1 of 1: Insomnia");
  expect(screen.getByRole("button", { name: "Make emergency tracks" })).toHaveProperty("disabled", true);
  await act(async () => finish("/music/Gig emergency tracks"));
  expect(screen.getByRole("status").textContent).toBe("The emergency tracks and their cue card are in /music/Gig emergency tracks.");
});

it("stops between songs and says no folder was finished", async () => {
  make.mockImplementation(
    (_p: Playlist, _s: LibrarySong[], options: EmergencyOptions) =>
      new Promise((resolve) => options.signal?.addEventListener("abort", () => resolve(null))),
  );
  render(<EmergencyTracks playlist={playlist} songs={songs} />);
  fireEvent.click(screen.getByRole("button", { name: "Make emergency tracks" }));
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Stop" })));
  expect(screen.getByRole("status").textContent).toBe("Stopped. No folder was finished.");
});

it("says why it failed", async () => {
  make.mockRejectedValue(new Error("Missing or damaged audio: Bass."));
  render(<EmergencyTracks playlist={playlist} songs={songs} />);
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Make emergency tracks" })));
  expect(screen.getByRole("alert").textContent).toBe("The emergency tracks were not made: Missing or damaged audio: Bass. No folder was finished.");
});
