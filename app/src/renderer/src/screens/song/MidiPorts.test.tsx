import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MidiPorts } from "./MidiPorts";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("MidiPorts", () => {
  it("lists the ports only when asked, without asking for permission in a browser", async () => {
    const requestMIDIAccess = vi.fn();
    vi.stubGlobal("navigator", { ...navigator, requestMIDIAccess, permissions: { query: async () => ({ state: "prompt" }) } });
    render(<MidiPorts />);
    expect(screen.queryByLabelText("MIDI ports")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "List MIDI ports" }));
    await waitFor(() => expect(screen.getByLabelText("MIDI ports").textContent).toContain("Ports: not listed"));
    expect(requestMIDIAccess).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Copy MIDI port list" })).toBeTruthy();
  });
});
