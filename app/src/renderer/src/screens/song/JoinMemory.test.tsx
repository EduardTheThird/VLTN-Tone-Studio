import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { pairMemory } from "@/song/performance/join-memory";
import { JoinMemory } from "./JoinMemory";

const memory = vi.hoisted(() => vi.fn());
vi.mock("@/host", () => ({ host: { app: { memory } } }));

afterEach(cleanup);

const GiB = 1024 ** 3;

it("shows the heaviest join and, apart from it, what the app measured", async () => {
  memory.mockResolvedValue({ workingSetKb: 1024 * 1024, peakWorkingSetKb: 2 * 1024 * 1024, totalKb: 8 * 1024 * 1024, freeKb: 4 * 1024 * 1024 });
  const pairs = pairMemory([{ audio: 0.2 * GiB, render: 0, variants: 0 }, { audio: 1 * GiB, render: 0.4 * GiB, variants: 0 }, { audio: 0.1 * GiB, render: 0, variants: 0 }]);
  render(<JoinMemory pairs={pairs} />);
  const section = screen.getByRole("region", { name: "Memory for the set" });
  expect(section.textContent).toContain("Heaviest moment for memory: entry 1 with entry 2 loaded next, about 1.60 GiB");
  expect(section.textContent).toContain("over the 1.5 GiB budget");
  expect(await screen.findByText(/Measured now: the app uses 1\.0 GB/)).toBeTruthy();
  expect(memory).toHaveBeenCalledTimes(1);
});

it("shows nothing when no entry could be estimated", () => {
  memory.mockResolvedValue(null);
  const { container } = render(<JoinMemory pairs={[null, undefined]} />);
  expect(container.textContent).toBe("");
});
