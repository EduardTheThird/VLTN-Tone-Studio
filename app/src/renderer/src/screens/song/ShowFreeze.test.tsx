import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { LibrarySong, Playlist } from "@shared/song-library";
import { freezeShow } from "@shared/show-freeze";
import { useSongLibrary } from "@/song/library";
import { ShowFreeze } from "./ShowFreeze";

vi.mock("@/host", () => ({ host: { song: { library: {} } } }));

const A = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const B = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
const song = (id: string, title: string, bpm = "120"): LibrarySong => ({
  id,
  title,
  artist: "",
  sourceName: "",
  duration: 100,
  audio: [],
  settings: { ":bpm": bpm },
  updated: "",
});
const songs = [song(A, "Insomnia"), song(B, "Silence")];
const playlist = (extra: Partial<Playlist> = {}): Playlist => ({ id: "11111111-1111-1111-1111-111111111111", name: "Gig", songs: [A, B], ...extra });

afterEach(cleanup);

it("freezes the show as it is now", () => {
  const updatePlaylist = vi.fn(async () => true);
  act(() => useSongLibrary.setState({ updatePlaylist }));
  render(<ShowFreeze playlist={playlist()} ids={[A, B]} songs={songs} disabled={false} />);
  fireEvent.click(screen.getByRole("button", { name: "Freeze for tonight" }));
  expect(updatePlaylist).toHaveBeenCalledTimes(1);
  const [, change] = updatePlaylist.mock.calls[0] as unknown as [string, Pick<Playlist, "frozen">];
  expect(change.frozen?.entries.map((e) => e.title)).toEqual(["Insomnia", "Silence"]);
});

it("says nothing changed, then lists what did, and can unfreeze", () => {
  const updatePlaylist = vi.fn(async () => true);
  act(() => useSongLibrary.setState({ updatePlaylist }));
  const frozen = freezeShow([A, B], songs, undefined, "2026-12-16T16:02:00.000Z");
  const view = render(<ShowFreeze playlist={playlist({ frozen })} ids={[A, B]} songs={songs} disabled={false} />);
  expect(screen.getByRole("status").textContent).toContain("Nothing has changed since.");
  view.rerender(<ShowFreeze playlist={playlist({ frozen, songs: [B, A] })} ids={[B, A]} songs={[song(A, "Insomnia", "126"), songs[1]]} disabled={false} />);
  const alert = screen.getByRole("alert").textContent ?? "";
  expect(alert).toContain("Changed since you froze it on");
  expect(alert).toContain("The running order changed.");
  expect(alert).toContain("Insomnia: tempo changed.");
  fireEvent.click(screen.getByRole("button", { name: "Unfreeze" }));
  expect(updatePlaylist).toHaveBeenCalledWith("11111111-1111-1111-1111-111111111111", { frozen: undefined });
});
