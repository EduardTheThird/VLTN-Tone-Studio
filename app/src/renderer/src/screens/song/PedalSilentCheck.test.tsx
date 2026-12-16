import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { usePedalDrumsCheck } from "@/song/performance/pedal-drums-check";
import { PedalSilentCheck } from "./PedalSilentCheck";

afterEach(() => {
  cleanup();
  usePedalDrumsCheck.setState({ since: null });
});

describe("PedalSilentCheck", () => {
  it("shows nothing while the pedal is not in doubt", () => {
    const { container } = render(<PedalSilentCheck playing={false} />);
    expect(container.textContent).toBe("");
  });
  it("asks the performer to confirm the RC-10R is silent, then lets the fallback drums play", () => {
    usePedalDrumsCheck.setState({ since: 1 });
    render(<PedalSilentCheck playing />);
    expect(screen.getByRole("status").textContent).toContain("may still be playing");
    expect(screen.getByRole("status").textContent).toContain("from the next Play");
    fireEvent.click(screen.getByRole("button", { name: "The RC-10R is silent" }));
    expect(usePedalDrumsCheck.getState().since).toBeNull();
    expect(screen.queryByRole("status")).toBeNull();
  });
});
