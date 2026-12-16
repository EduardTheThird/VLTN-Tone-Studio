import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { BandTabStyles } from "./BandTabStyles";
import type { PcmAudio } from "@/song/types";

const player = vi.hoisted(() => ({ start: vi.fn(), replace: vi.fn(), stop: vi.fn() }));
vi.mock("@/song/band/style-audition", () => ({ startStyleLoop: player.start }));

const saved: PcmAudio = { sampleRate: 44100, channels: [new Float32Array([0.1])] };
const draft: PcmAudio = { sampleRate: 44100, channels: [new Float32Array([0.2])] };
const passages = [{ id: "into-chorus", label: "Into Chorus", start: 4, end: 12 }];

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

it("changes the playing loop in place and waits for Use these styles before applying anything", async () => {
  player.start.mockReturnValue({ replace: player.replace, stop: player.stop });
  const onApply = vi.fn();
  const renderStyle = vi.fn().mockResolvedValue({ audio: draft });
  const baseMix = vi.fn().mockReturnValue(saved);
  render(<BandTabStyles active blocked={false} passages={passages} baseMix={baseMix} render={renderStyle} onApply={onApply} onPlaying={vi.fn()} />);
  fireEvent.click(screen.getByRole("button", { name: "Loop audition" }));
  expect(player.start).toHaveBeenCalledWith(saved, "into-chorus");
  fireEvent.change(screen.getByRole("combobox", { name: "Drum style" }), { target: { value: "dance" } });
  await waitFor(() => expect(player.replace).toHaveBeenCalledWith(draft, "into-chorus"));
  fireEvent.change(screen.getByRole("combobox", { name: "Bass style" }), { target: { value: "punk" } });
  await waitFor(() => expect(renderStyle).toHaveBeenLastCalledWith(passages[0], { drums: "dance", bass: "punk" }, expect.any(AbortSignal), undefined));
  expect(player.start).toHaveBeenCalledOnce();
  expect(onApply).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole("button", { name: "Original recording" }));
  expect(baseMix).toHaveBeenLastCalledWith(passages[0], true);
  expect(player.replace).toHaveBeenLastCalledWith(saved, "into-chorus");
  const renders = renderStyle.mock.calls.length;
  fireEvent.click(screen.getByRole("button", { name: "Original recording" }));
  expect(player.replace).toHaveBeenLastCalledWith(draft, "into-chorus");
  expect(renderStyle).toHaveBeenCalledTimes(renders);
  fireEvent.click(screen.getByRole("button", { name: "Use these styles" }));
  expect(onApply).toHaveBeenCalledWith({ drums: "dance", bass: "punk" }, undefined);
  expect(player.stop).toHaveBeenCalledOnce();
});

it("discards old renders when choices change quickly or the tab closes", async () => {
  player.start.mockReturnValue({ replace: player.replace, stop: player.stop });
  let resolve!: (value: { audio: PcmAudio }) => void;
  const renderStyle = vi.fn()
    .mockReturnValueOnce(new Promise((done) => { resolve = done; }))
    .mockResolvedValue({ audio: draft });
  const props = { blocked: false, passages, baseMix: () => saved, render: renderStyle, onApply: vi.fn(), onPlaying: vi.fn() };
  const view = render(<BandTabStyles active {...props} />);
  fireEvent.click(screen.getByRole("button", { name: "Loop audition" }));
  const drums = screen.getByRole("combobox", { name: "Drum style" });
  fireEvent.change(drums, { target: { value: "dance" } });
  fireEvent.change(drums, { target: { value: "metal" } });
  await act(async () => resolve({ audio: saved }));
  expect(player.replace).toHaveBeenCalledExactlyOnceWith(draft, "into-chorus");
  view.rerender(<BandTabStyles active={false} {...props} />);
  expect(player.stop).toHaveBeenCalledOnce();
  expect(props.onApply).not.toHaveBeenCalled();
});


it("auditions guitar and tap recommendations and applies only to the selected section", async () => {
  const position = vi.fn().mockReturnValueOnce(0.2).mockReturnValueOnce(0.7).mockReturnValueOnce(1.2);
  player.start.mockReturnValue({ replace: player.replace, stop: player.stop, position });
  const selectedPassage = { ...passages[0], sectionId: "chorus", sectionName: "Chorus" };
  const onApply = vi.fn();
  const renderStyle = vi.fn().mockResolvedValue({ audio: draft });
  const match = vi.fn().mockReturnValue({
    drums: [{ style: "dance", score: 1 }], bass: [{ style: "punk", score: 1 }], feel: "unclear", leftOut: { meter: 0, feel: 0 },
  });
  render(<BandTabStyles active blocked={false} hasGuitar passages={[selectedPassage]} baseMix={() => saved}
    render={renderStyle} onApply={onApply} onPlaying={vi.fn()} match={match} />);
  fireEvent.change(screen.getByRole("combobox", { name: "Style scope" }), { target: { value: "section" } });
  fireEvent.click(screen.getByRole("button", { name: "Match guitar stem" }));
  expect(match).toHaveBeenLastCalledWith(selectedPassage, { kind: "guitar" });
  fireEvent.click(screen.getByRole("button", { name: "Loop audition" }));
  for (let count = 0; count < 3; count++) fireEvent.click(screen.getByRole("button", { name: /^Tap rhythm/ }));
  fireEvent.click(screen.getByRole("button", { name: "Find from taps" }));
  expect(match).toHaveBeenLastCalledWith(selectedPassage, { kind: "taps", accents: [
    { time: 4.2, weight: 1 }, { time: 4.7, weight: 1 }, { time: 5.2, weight: 1 },
  ] });
  fireEvent.click(screen.getByRole("button", { name: "Dance" }));
  await waitFor(() => expect(renderStyle).toHaveBeenLastCalledWith(selectedPassage, { drums: "dance" }, expect.any(AbortSignal), "chorus"));
  expect(onApply).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Use these styles" }));
  expect(onApply).toHaveBeenCalledWith({ drums: "dance" }, "chorus");
});

it("says the feel heard and what was left out, and keeps other meters and feels when asked (spec 251)", () => {
  const match = vi.fn().mockReturnValue({
    drums: [{ style: "rock", score: 1 }], bass: [{ style: "rock", score: 1 }], feel: "straight", leftOut: { meter: 2, feel: 1 },
  });
  render(<BandTabStyles active blocked={false} hasGuitar passages={passages} baseMix={() => saved}
    render={vi.fn()} onApply={vi.fn()} onPlaying={vi.fn()} match={match} />);
  fireEvent.click(screen.getByRole("button", { name: "Match guitar stem" }));
  expect(match).toHaveBeenLastCalledWith(passages[0], { kind: "guitar" });
  expect(screen.getByText(
    "Matches from the guitar stem. Straight feel heard. Left out 2 styles with another number of beats in a bar and 1 triplet style.",
  )).toBeTruthy();
  fireEvent.click(screen.getByRole("checkbox", { name: "Include other meters and feels" }));
  fireEvent.click(screen.getByRole("button", { name: "Match guitar stem" }));
  expect(match).toHaveBeenLastCalledWith(passages[0], { kind: "guitar", reinterpret: true });
});
