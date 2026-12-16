import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { Rc10rSetupCard, rc10rSummary, transferText, type Rc10rSetupState } from "./Rc10rSetupCard";
import { resolveDrums } from "@/song/band/drum-source";

afterEach(cleanup);

const ready = (over: Partial<Rc10rSetupState> = {}): Rc10rSetupState => {
  const base = { hasCues: true, transfer: "Transfer confirmed" as const, outputName: "GP-180", armed: true, choice: "pedal" as const, fallbackWhy: "" };
  const merged = { ...base, ...over };
  const drums = over.drums ?? resolveDrums({ choice: merged.choice, fallback: "generated", hasRhythmCues: merged.hasCues, armed: merged.armed && !!merged.outputName });
  return { ...merged, drums };
};
const actions = () => ({ onChoosePedalDrums: vi.fn(), onEnableMidi: vi.fn(), onChooseOutput: vi.fn(), onSendCues: vi.fn() });
const show = (state: Rc10rSetupState, a = actions()) => {
  render(
    <Rc10rSetupCard state={state} {...a}>
      <p>advanced</p>
    </Rc10rSetupCard>,
  );
  return a;
};
const line = (id: string) => document.querySelector(`[data-line="${id}"]`) as HTMLElement;

it("shows every line ticked and the ready summary when all is set", () => {
  show(ready());
  for (const id of ["cues", "transfer", "output", "send", "drums"]) expect(line(id).dataset.ok).toBe("true");
  expect(screen.getAllByText("Ready: the RC-10R plays drums").length).toBeGreaterThan(0);
  expect(screen.queryByRole("button", { name: /Build cues|Confirm transfer|Choose output|Turn on Send cues|Use pedal drums/ })).toBeNull();
  expect(within(line("output")).getByText(/GP-180/)).toBeTruthy();
});

it("marks missing cues and opens Details to build them", () => {
  show(ready({ hasCues: false }));
  expect(line("cues").dataset.ok).toBe("false");
  expect(document.querySelector("details")!.open).toBe(false);
  fireEvent.click(screen.getByRole("button", { name: "Build cues…" }));
  expect(document.querySelector("details")!.open).toBe(true);
});

it("marks an unconfirmed transfer", () => {
  show(ready({ transfer: "Needs transfer confirmation" }));
  expect(line("transfer").dataset.ok).toBe("false");
  expect(line("transfer").textContent).toContain("Confirm the transferred rhythm on the pedal");
  fireEvent.click(screen.getByRole("button", { name: "Confirm transfer…" }));
  expect(document.querySelector("details")!.open).toBe(true);
});

it("marks a missing output and offers the existing output actions", () => {
  const a = show(ready({ outputName: "", armed: false }));
  expect(line("output").dataset.ok).toBe("false");
  fireEvent.click(screen.getByRole("button", { name: "Choose output" }));
  fireEvent.click(screen.getByRole("button", { name: "Enable system MIDI" }));
  expect(a.onChooseOutput).toHaveBeenCalled();
  expect(a.onEnableMidi).toHaveBeenCalled();
});

it("marks Send cues off and turns it on", () => {
  const a = show(ready({ armed: false }));
  expect(line("send").dataset.ok).toBe("false");
  fireEvent.click(screen.getByRole("button", { name: "Turn on Send cues" }));
  expect(a.onSendCues).toHaveBeenCalled();
});

it("marks drums that are not the pedal and chooses pedal drums", () => {
  const a = show(ready({ choice: "generated" }));
  expect(line("drums").dataset.ok).toBe("false");
  fireEvent.click(screen.getByRole("button", { name: "Use pedal drums for this song" }));
  expect(a.onChoosePedalDrums).toHaveBeenCalled();
});

it("says the fallback when the pedal was chosen but is not ready", () => {
  show(ready({ armed: false, fallbackWhy: "Send cues off" }));
  expect(screen.getAllByText(/Not ready: playing generated drums \(fallback\)/).length).toBeGreaterThan(0);
  expect(screen.getAllByRole("status")[0].textContent).toContain("Send cues off");
});

it("keeps the advanced controls inside a collapsed Details", () => {
  show(ready());
  const details = document.querySelector("details")!;
  expect(details.open).toBe(false);
  expect(details.textContent).toContain("advanced");
});

it("summary follows resolveDrums", () => {
  const choice = "pedal" as const;
  expect(rc10rSummary({ choice, drums: resolveDrums({ choice, fallback: "original", hasRhythmCues: false, armed: true }) })).toBe(
    "Not ready: playing original drums (fallback)",
  );
  expect(rc10rSummary({ choice: "both", drums: resolveDrums({ choice: "both", fallback: "original", hasRhythmCues: true, armed: true }) })).toBe(
    "Not ready: this song plays both drums, not the RC-10R",
  );
});

it("calls a song that plays its own drums a choice, not a fault", () => {
  const choice = "original" as const;
  expect(rc10rSummary({ choice, drums: resolveDrums({ choice, fallback: "original", hasRhythmCues: false, armed: false }) })).toBe(
    "RC-10R not used: this song plays the original drums",
  );
});

it("words the transfer state as the next step", () => {
  expect(transferText("Needs export")).toBe("Export the rhythm, then confirm it on the pedal");
  expect(transferText("Needs transfer confirmation")).toBe("Confirm the transferred rhythm on the pedal");
  expect(transferText("Transfer confirmed")).toBe("Rhythm transferred and marked by you on the pedal. Play it once to hear it");
});

it("marks a missing break assignment and opens the controls from the fix button", () => {
  const state = ready({ dynamics: [{ label: "RHY BREAK CC" }] });
  const onClick = vi.fn();
  render(<Rc10rSetupCard state={state} onChoosePedalDrums={onClick} onEnableMidi={onClick} onChooseOutput={onClick} onSendCues={onClick}><input aria-label="RHY BREAK CC" /></Rc10rSetupCard>);
  expect(line("RHY BREAK CC").getAttribute("data-ok")).toBe("false");
  fireEvent.click(screen.getByRole("button", { name: "Set RHY BREAK CC…" }));
  expect(screen.getByLabelText("RHY BREAK CC").closest("details")?.open).toBe(true);
});

it("shows the pedal's own settings next to what the song's cues send (spec 174)", () => {
  const onReadPedal = vi.fn();
  render(
    <Rc10rSetupCard
      state={ready({
        pedal: {
          readAt: "2026-11-28T10:00:00Z",
          checks: [
            { id: "channel", label: "Control channel (RX CTRL CH)", ok: true, pedal: "channel 2", app: "channel 2" },
            { id: "rhythmBreak", label: "Rhythm break", ok: false, pedal: "OFF", app: "CC#84" },
          ],
        },
      })}
      {...actions()}
      onReadPedal={onReadPedal}
    >
      <p>advanced</p>
    </Rc10rSetupCard>,
  );
  expect(line("pedal-channel").dataset.ok).toBe("true");
  expect(line("pedal-rhythmBreak").dataset.ok).toBe("false");
  expect(within(line("pedal-rhythmBreak")).getByText(/Rhythm break is OFF; the app sends CC#84/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Read again" }));
  expect(onReadPedal).toHaveBeenCalled();
});

it("offers a read when the pedal's settings are unknown", () => {
  const onReadPedal = vi.fn();
  render(
    <Rc10rSetupCard state={ready({ pedal: { readAt: null, checks: null } })} {...actions()} onReadPedal={onReadPedal}>
      <p>advanced</p>
    </Rc10rSetupCard>,
  );
  fireEvent.click(within(line("pedal-settings")).getByRole("button", { name: "Read the RC-10R…" }));
  expect(onReadPedal).toHaveBeenCalled();
});

it("shows the newest bench result as a note on the checklist, never as a step with a fix (spec 222)", () => {
  show(ready({ bench: { ok: false, text: "Bench test no longer matches this song's cues (tested 16 Dec 2026, USB MIDI): the song's tempo or first beat changed since the test" } }));
  expect(line("bench").dataset.ok).toBe("false");
  expect(within(line("bench")).queryByRole("button")).toBeNull();
  cleanup();
  show(ready({ bench: { ok: true, text: "Bench test on 16 Dec 2026, USB MIDI: all 3 cues passed" } }));
  expect(line("bench").dataset.ok).toBe("true");
  cleanup();
  show(ready({ bench: null }));
  expect(line("bench")).toBeNull();
});
