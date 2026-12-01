import { render, screen } from "@testing-library/react";
import { beforeEach, expect, it } from "vitest";
import { setClockPosition } from "@/song/performance/playback-clock";
import { StageRoadMap } from "./StageRoadMap";

const sections = [
  { id: "i", name: "Intro", start: 0, end: 10, mode: "continue" as const },
  { id: "v", name: "Verse", start: 10, end: 40, mode: "continue" as const },
  { id: "c", name: "Chorus", start: 40, end: 60, mode: "continue" as const },
];

beforeEach(() => setClockPosition(0));

it("sizes each section by its length and marks the current and next ones", () => {
  setClockPosition(15);
  render(<StageRoadMap sections={sections} duration={60} />);
  const items = screen.getAllByRole("listitem");
  expect(items.map((item) => item.style.flexGrow)).toEqual(["10", "30", "20"]);
  expect(items[1].getAttribute("aria-current")).toBe("step");
  expect(items[2].dataset.next).toBe("true");
  expect(items[0].getAttribute("aria-current")).toBeNull();
});

it("shows nothing for a song without sections", () => {
  const { container } = render(<StageRoadMap sections={[]} duration={60} />);
  expect(container.textContent).toBe("");
});
