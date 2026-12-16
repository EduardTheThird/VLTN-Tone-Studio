import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { HardwareEvidence } from "./HardwareEvidence";

afterEach(cleanup);

const levels = () => screen.getAllByRole("listitem").map((li) => li.getAttribute("data-level"));

it("names the pedal, firmware and link, and keeps a failure apart from a pass", () => {
  render(<HardwareEvidence device="gp180" firmware="1.1.1" transport="bluetooth" />);
  const card = screen.getByLabelText("What has been checked on a real pedal");
  expect(card.textContent).toContain("GP-180 · firmware 1.1.1 · Bluetooth");
  const packed = screen.getByText("Several commands in one Bluetooth packet").closest("li");
  expect(packed?.textContent).toContain("Observed on one setup");
  expect(packed?.textContent).toContain("Earlier it failed");
  const clock = screen.getByText("Continuous MIDI clock").closest("li");
  expect(clock?.getAttribute("data-level")).toBe("failed");
  expect(screen.getByText("Editor writes").closest("li")?.textContent).toContain("Off on purpose");
});

it("claims no hardware result for a simulated or unidentified pedal", () => {
  const view = render(<HardwareEvidence device="gp180" firmware={null} transport="simulated" />);
  expect(screen.getByLabelText("What has been checked on a real pedal").textContent).toContain("firmware not read yet · Simulated pedal");
  expect(new Set(levels())).toEqual(new Set(["simulated"]));
  view.rerender(<HardwareEvidence device={null} firmware={null} transport="usb" />);
  expect(screen.getByText(/Pedal not identified/)).toBeTruthy();
  expect(new Set(levels())).toEqual(new Set(["unknown"]));
});
