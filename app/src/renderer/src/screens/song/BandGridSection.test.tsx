import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { fixedBeatGrid, type BeatGrid } from "@/song/band/beat-grid";
import { barSpans } from "@/song/band/timing";
import { BandGridSection } from "./BandGridSection";

afterEach(cleanup);

function setup(start: BeatGrid) {
  let grid = start;
  const onGrid = vi.fn((next: BeatGrid | null) => {
    if (next) grid = next;
  });
  const props = { harmony: [], blocked: false, busy: false, work: null, onGrid, onFind: vi.fn(), onCancel: vi.fn(), onFixed: vi.fn(), onSetTempo: vi.fn(), view: "timing" as const };
  const view = render(<BandGridSection {...props} grid={grid} />);
  const rerender = () => view.rerender(<BandGridSection {...props} grid={grid} />);
  return { onGrid, rerender, current: () => grid };
}

it("previews and sets one short bar, moving the later bar lines with it, and takes it back (spec 239)", () => {
  const { onGrid, rerender, current } = setup(fixedBeatGrid(120, 0, 4, 20));
  fireEvent.change(screen.getByLabelText("Bar to move"), { target: { value: "3" } });
  expect(screen.getByRole("button", { name: "Set bar length" })).toHaveProperty("disabled", true);
  fireEvent.change(screen.getByLabelText("Length of bar 3 in beats"), { target: { value: "2" } });
  expect(screen.getByText(/Bar 3 becomes 2 beats long\. The \d+ bar lines after it move 2 beats earlier, so bar 4 starts at 0:05\.00 instead of 0:06\.00/)).toBeTruthy();

  fireEvent.click(screen.getByRole("button", { name: "Set bar length" }));
  expect(onGrid).toHaveBeenCalledTimes(1);
  expect(barSpans(current()).slice(0, 4).map((span) => span.beats)).toEqual([4, 4, 2, 4]);
  rerender();
  expect((screen.getByLabelText("Length of bar 3 in beats") as HTMLSelectElement).value).toBe("2");

  fireEvent.click(screen.getByRole("button", { name: "Undo bar length" }));
  expect(barSpans(current()).slice(0, 4).map((span) => span.beats)).toEqual([4, 4, 4, 4]);
  rerender();
  expect(screen.queryByRole("button", { name: "Undo bar length" })).toBeNull();
});
