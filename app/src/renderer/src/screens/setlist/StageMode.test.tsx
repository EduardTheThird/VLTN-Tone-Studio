import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useDevice } from "@/state/device";
import { useTheme } from "@/state/theme";
import { useSetlists } from "./store";

const power = vi.hoisted(() => vi.fn(async (_token: string, _on: boolean) => {}));
vi.mock("@/host", () => ({ host: { song: { stagePower: power } } }));

import { StageMode } from "./StageMode";

const gig = { id: "gig", name: "Friday", device: "gp5" as const, items: [{ id: "a", slot: 4, name: "Clean", note: "Capo 2" }] };

beforeEach(() => {
  power.mockClear();
  useTheme.setState({ theme: "dark", choice: "dark" });
  useDevice.setState({ status: "connected", device: "gp5", busy: null, slot: 4 });
  useSetlists.setState({ setlists: [gig], currentId: "gig", stage: true });
});
afterEach(() => {
  cleanup();
  useSetlists.setState({ stage: false });
});

it("uses the Performance theme and switches Daylight from its header", () => {
  render(<StageMode />);
  const region = screen.getByRole("region", { name: "Stage mode" });
  expect(region.dataset.theme).toBe("dark");
  fireEvent.click(screen.getByRole("button", { name: "Daylight" }));
  expect(useTheme.getState().choice).toBe("daylight");
  expect(region.dataset.theme).toBe("daylight");
  expect(screen.getByRole("button", { name: "Daylight" }).getAttribute("aria-pressed")).toBe("true");
});

it("keeps the computer awake while it shows, and lets go when it closes", () => {
  render(<StageMode />);
  expect(power).toHaveBeenLastCalledWith(expect.any(String), true);
  fireEvent.click(screen.getByRole("button", { name: "Leave stage mode" }));
  expect(power).toHaveBeenLastCalledWith(expect.any(String), false);
});
