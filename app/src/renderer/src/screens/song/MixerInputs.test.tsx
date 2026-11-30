import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { PerformanceSession } from "@/song/performance/session";
import { defaultInput, MixerInputs } from "./MixerInputs";

vi.mock("@/song/performance/session", () => ({
  useSession: (session: { state: unknown }, select: (state: unknown) => unknown) => select(session.state),
}));

const inputs = [
  { kind: "audioinput", deviceId: "default", label: "Default - MacBook Pro Microphone" },
  { kind: "audioinput", deviceId: "mic", label: "MacBook Pro Microphone" },
  { kind: "audioinput", deviceId: "onyx", label: "Onyx8" },
];

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem("vltn.card.mixer-inputs", "open");
  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true,
    value: { enumerateDevices: vi.fn(async () => inputs), addEventListener: vi.fn(), removeEventListener: vi.fn() },
  });
});
afterEach(() => cleanup());

it("picks the saved input, else a known mixer", () => {
  const list = [
    { deviceId: "mic", label: "MacBook Pro Microphone" },
    { deviceId: "onyx", label: "Onyx8" },
  ];
  expect(defaultInput(list, "")?.deviceId).toBe("onyx");
  expect(defaultInput(list, "mic")?.deviceId).toBe("mic");
  expect(defaultInput([list[0]], "")).toBeNull();
});

it("lists the inputs without the system default and selects the Onyx8", async () => {
  const session = { state: { playing: false, player: null, sections: [] } } as unknown as PerformanceSession;
  render(<MixerInputs session={session} songTitle="Insomnia" />);
  const select = screen.getByLabelText("Input device") as HTMLSelectElement;
  await waitFor(() => expect(select.value).toBe("onyx"));
  expect(Array.from(select.options).map((o) => o.textContent)).toEqual(["Choose an input", "MacBook Pro Microphone", "Onyx8"]);
  expect(screen.getByRole("button", { name: "Listen to inputs" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Measure delay" })).toBeTruthy();
});
