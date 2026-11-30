import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it } from "vitest";
import { defaultBindings, stopLearn, useRemoteLearn, type Binding } from "@/song/performance/bindings";
import { usePedalLibrary } from "@/song/performance/pedal-library";
import { useMidiConfiguration } from "@/song/performance/midi-configuration";
import { RemoteControlSettings, withChannel } from "./RemoteControlSettings";

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem("vltn.card.remote-control", "open");
  stopLearn();
  useMidiConfiguration.getState().update({ bindings: defaultBindings() });
});
afterEach(() => cleanup());

it("is closed by default, and lists each action with its bindings when opened", () => {
  localStorage.removeItem("vltn.card.remote-control");
  render(<RemoteControlSettings inputReady />);
  const title = screen.getByRole("button", { name: "Remote control" });
  expect(title.getAttribute("aria-expanded")).toBe("false");
  fireEvent.click(title);
  expect(screen.queryByText("Next song")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Edit remote control" }));
  expect(screen.getByText("Next section")).toBeTruthy();
  expect(screen.getByText("Key PageDown")).toBeTruthy();
  expect(screen.getByText("Any channel · CC 80 64–127 · Momentary")).toBeTruthy();
});

it("starts a key Learn that the session completes, and says so while it waits", () => {
  render(<RemoteControlSettings inputReady={false} />);
  fireEvent.click(screen.getByRole("button", { name: "Edit remote control" }));
  const row = screen.getByText("Previous song").closest("li") as HTMLElement;
  fireEvent.click(within(row).getByRole("button", { name: "Learn key" }));
  expect(useRemoteLearn.getState().target).toEqual({ source: "key", action: "song.previous" });
  expect(screen.getByRole("status").textContent).toContain("Learning Previous song");
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  expect(useRemoteLearn.getState().target).toBeNull();
});

it("disables MIDI Learn until a MIDI input is selected", () => {
  render(<RemoteControlSettings inputReady={false} />);
  fireEvent.click(screen.getByRole("button", { name: "Edit remote control" }));
  const midi = screen.getAllByRole("button", { name: "Learn MIDI" })[0] as HTMLButtonElement;
  expect(midi.disabled).toBe(true);
  expect(screen.getByText(/Choose a MIDI input/)).toBeTruthy();
});

it("removes a binding and saves the list", () => {
  render(<RemoteControlSettings inputReady />);
  fireEvent.click(screen.getByRole("button", { name: "Edit remote control" }));
  fireEvent.click(screen.getByRole("button", { name: "Remove Key PageDown" }));
  expect(useMidiConfiguration.getState().bindings.some((b) => b.source === "key" && b.match.key === "PageDown")).toBe(false);
  fireEvent.click(screen.getByRole("button", { name: "Reset to defaults" }));
  expect(useMidiConfiguration.getState().bindings).toHaveLength(defaultBindings().length);
});

it("warns when a binding listens on every channel, including the channels the app sends cues on", () => {
  usePedalLibrary.getState().setOwned("boss-rc10r", true);
  render(<RemoteControlSettings inputReady />);
  fireEvent.click(screen.getByRole("button", { name: "Edit remote control" }));
  const alert = screen.getByRole("alert");
  expect(alert.textContent).toContain("Play or pause");
  expect(alert.textContent).toContain("2 (BOSS RC-10R)");
  usePedalLibrary.getState().setOwned("boss-rc10r", false);
});

it("limits a binding to one channel, and refuses a channel that would clash with another binding", () => {
  const bindings: Binding[] = [
    { action: "transport.playPause", source: "midi", match: { status: 0xb0, data1: 80 } },
    { action: "section.next", source: "midi", match: { status: 0xb0, channel: 10, data1: 80 } },
  ];
  expect(withChannel(bindings, 0, 9)?.match).toEqual({ status: 0xb0, data1: 80, channel: 9 });
  expect(withChannel(bindings, 0, 10)).toBeNull();
  expect(withChannel(bindings, 1, undefined)).toBeNull();
  // An any-channel binding overlaps every channel, so the second can only move once the first is limited.
  expect(withChannel(bindings, 1, 11)).toBeNull();
  const limited = [withChannel(bindings, 0, 9) as Binding, bindings[1]];
  expect(withChannel(limited, 1, 11)).toEqual({ ...bindings[1], match: { status: 0xb0, channel: 11, data1: 80 } });
});
