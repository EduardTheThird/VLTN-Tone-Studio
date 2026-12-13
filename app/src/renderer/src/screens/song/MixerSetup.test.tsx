import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it } from "vitest";
import { useOutputSettings } from "@/song/audio/output-settings";
import { DEFAULT_OUTPUTS } from "@/song/audio/outputs";
import { MixerSetup } from "./MixerSetup";

const onyx = { deviceId: "onyx-usb", label: "Onyx8" };
const speakers = { deviceId: "speakers", label: "MacBook Pro Speakers" };

beforeEach(() => {
  localStorage.clear();
  useOutputSettings.getState().update(DEFAULT_OUTPUTS);
});
afterEach(() => cleanup());

it("shows nothing without a known mixer", () => {
  const { container } = render(<MixerSetup devices={[speakers]} clickEnabled />);
  expect(container.textContent).toBe("");
});

it("routes the set through a connected Onyx8 in one tap and lists the desk steps", () => {
  render(<MixerSetup devices={[speakers, onyx]} outputChannels={2} clickEnabled />);
  expect(screen.getByText(/Onyx8 is connected but Main is the system default/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Use Mackie Onyx8: backing on USB 1/2, click on USB 3/4" }));
  const config = useOutputSettings.getState().config;
  expect(config.deviceId).toBe("onyx-usb");
  expect(config.buses.click.channels).toEqual([2, 3]);
  expect(screen.getByText("Mackie Onyx8: backing on USB 1/2, click on USB 3/4.")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Mixer steps" }));
  expect(screen.getByRole("region", { name: "Mackie Onyx8 setup" }).textContent).toContain("Turn that strip's level knob fully down");
});
