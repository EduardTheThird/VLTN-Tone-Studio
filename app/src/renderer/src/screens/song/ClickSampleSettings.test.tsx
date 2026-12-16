import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

vi.mock("@/host", () => ({ host: { clickSamples: {} } }));
const { useClickSamples } = await import("@/song/performance/click-samples");
const { SectionCallSettings } = await import("./ClickSampleSettings");

afterEach(cleanup);

it("switches the song's calls on and off, and loads and clears a call for each kind of section", () => {
  const set = vi.fn(async () => {});
  const clear = vi.fn(async () => {});
  useClickSamples.setState({
    set,
    clear,
    "guide-chorus": { name: "chorus.wav", audio: { sampleRate: 100, channels: [new Float32Array(10)] } },
  });
  const onChange = vi.fn();
  render(<SectionCallSettings on={false} onChange={onChange} />);
  fireEvent.click(screen.getByRole("checkbox", { name: "Spoken section calls for this song" }));
  expect(onChange).toHaveBeenCalledWith(true);
  expect(screen.getByText("chorus.wav")).toBeTruthy();
  expect((screen.getByRole("button", { name: "Clear Verse call" }) as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: "Clear Chorus call" }));
  expect(clear).toHaveBeenCalledWith("guide-chorus");
  const file = new File([new Uint8Array(4)], "verse.wav");
  fireEvent.change(screen.getByLabelText("Verse call"), { target: { files: [file] } });
  expect(set).toHaveBeenCalledWith("guide-verse", file);
});
