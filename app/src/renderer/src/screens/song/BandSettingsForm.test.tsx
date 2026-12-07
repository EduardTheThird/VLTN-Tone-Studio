import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_BAND_SETTINGS, type BandSettings } from "@/song/band/arrangement";
import { Slider } from "@/components/ui/slider";
import { BandSettingsForm } from "./BandSettingsForm";

// jsdom has no layout: the Radix slider measures with this.
class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", ResizeObserverStub);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** The track element of a band slider, found from its root (the slider carries the aria-label). */
function trackOf(container: HTMLElement, label: string): HTMLElement {
  const root = container.querySelector<HTMLElement>(`[aria-label="${label}"]`);
  const track = root?.querySelector<HTMLElement>('[data-slot="slider-track"]');
  if (!track) throw new Error(`no track for ${label}`);
  return track;
}

function renderWith(settings: BandSettings) {
  return render(<BandSettingsForm settings={settings} followSources={["auto", "mix"]} onChange={vi.fn()} onStyle={vi.fn()} />);
}

describe("Band sliders", () => {
  it("show their full track at zero, as at any other value", () => {
    const zero: BandSettings = { ...DEFAULT_BAND_SETTINGS, swing: 0, complexity: 0, humanise: { ...DEFAULT_BAND_SETTINGS.humanise, amount: 0 } };
    const full: BandSettings = { ...DEFAULT_BAND_SETTINGS, swing: 0.75, complexity: 1, humanise: { ...DEFAULT_BAND_SETTINGS.humanise, amount: 1 } };
    for (const settings of [zero, full]) {
      const { container, unmount } = renderWith(settings);
      for (const label of ["Swing", "Complexity", "Humanise"]) {
        expect(trackOf(container, label).className).toContain("bg-white/15");
      }
      unmount();
    }
  });

  it("leaves the shared slider's track as the theme's, for every other slider", () => {
    const { container } = render(<Slider aria-label="Plain" min={0} max={100} value={[0]} />);
    const track = container.querySelector<HTMLElement>('[data-slot="slider-track"]');
    expect(track?.className).toContain("bg-muted");
    expect(track?.className).not.toContain("bg-white/15");
  });
});

describe("Kit", () => {
  it("shows Automatic until the song chooses a kit, then the kit's name", () => {
    expect(renderWith(DEFAULT_BAND_SETTINGS).container.querySelector('[aria-label="Drum kit"]')?.textContent).toContain("Automatic");
    cleanup();
    expect(renderWith({ ...DEFAULT_BAND_SETTINGS, kit: "rock" }).container.querySelector('[aria-label="Drum kit"]')?.textContent).toContain("Standard, heavier");
    cleanup();
    expect(renderWith({ ...DEFAULT_BAND_SETTINGS, kit: "standard" }).container.querySelector('[aria-label="Drum kit"]')?.textContent).toBe("Standard");
  });
});

describe("Room", () => {
  it("shows the drum room amount as a percentage, on a full-track slider", () => {
    const { container } = renderWith({ ...DEFAULT_BAND_SETTINGS, drumRoom: 0.25 });
    expect(container.textContent).toContain("Room 25%");
    expect(trackOf(container, "Room").className).toContain("bg-white/15");
    expect(container.querySelector('[aria-label="Room"] [role="slider"]')?.getAttribute("aria-valuenow")).toBe("25");
  });
});

describe("Bass arrangement", () => {
  it("shows the original bass, the default, as the choice", () => {
    const { container } = renderWith(DEFAULT_BAND_SETTINGS);
    expect(container.querySelector('[aria-label="Bass arrangement"]')?.textContent).toContain("Original pitches, new rhythm");
  });

  it("shows chords when the song takes its bass from the chords", () => {
    const { container } = renderWith({ ...DEFAULT_BAND_SETTINGS, bassFrom: "chords" });
    expect(container.querySelector('[aria-label="Bass arrangement"]')?.textContent).toContain("Chords");
  });
});

it("shows the saved bass sound and the two opt-in choices", () => {
  const display = (settings: BandSettings) => {
    const view = renderWith(settings);
    const label = view.getByRole("combobox", { name: "Bass sound" }).textContent;
    view.unmount();
    return label;
  };
  expect(display(DEFAULT_BAND_SETTINGS)).toBe("Saved sound");
  expect(display({ ...DEFAULT_BAND_SETTINGS, bassSampleVersion: 2 })).toBe("Fingers");
  expect(display({ ...DEFAULT_BAND_SETTINGS, bassSampleVersion: 2, bassSound: "pick" })).toBe("Pick");
});


it("offers Live band changes off by default with the decoded memory estimate", () => {
  const changed = vi.fn();
  const view = render(<BandSettingsForm settings={DEFAULT_BAND_SETTINGS} followSources={["auto"]} onChange={changed} onStyle={vi.fn()} songSeconds={300} />);
  const toggle = view.getByRole("switch", { name: "Live band changes" });
  expect(toggle.getAttribute("aria-checked")).toBe("false");
  expect(view.getByText(/about 423 MB/)).toBeTruthy();
  toggle.click();
  expect(changed).toHaveBeenCalledWith({ liveVariants: true });
});
