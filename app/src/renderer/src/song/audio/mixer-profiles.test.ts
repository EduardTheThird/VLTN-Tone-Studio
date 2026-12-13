import { describe, expect, it } from "vitest";
import { applyMixerPreset, findMixer, mixerProfileFor, mixerRouteIssues, usesMixerPreset } from "./mixer-profiles";
import { DEFAULT_OUTPUTS } from "./outputs";

const onyx = { deviceId: "onyx-usb", label: "Onyx8" };
const bluetooth = { deviceId: "onyx-bt", label: "Onyx" };
const speakers = { deviceId: "speakers", label: "MacBook Pro Speakers" };

describe("mixer profiles", () => {
  it("recognises the USB device and never the Bluetooth input", () => {
    expect(mixerProfileFor("Onyx8")?.id).toBe("mackie-onyx8");
    expect(mixerProfileFor("Mackie Onyx 8")?.id).toBe("mackie-onyx8");
    expect(mixerProfileFor("Onyx")).toBeNull();
    expect(mixerProfileFor("Onyx8", 2)).toBeNull();
    expect(findMixer([speakers, bluetooth, onyx])?.device).toBe(onyx);
    expect(findMixer([{ deviceId: "default", label: "Default - Onyx8" }])).toBeNull();
  });

  it("puts Main on USB 1/2 and the click on USB 3/4, keeping gains", () => {
    const config = { ...DEFAULT_OUTPUTS, clickDevice: speakers, buses: { ...DEFAULT_OUTPUTS.buses, click: { channels: [0, 1] as [number, number], gain: 0.5 } } };
    const profile = mixerProfileFor("Onyx8")!;
    const next = applyMixerPreset(config, onyx, profile);
    expect(next.deviceId).toBe("onyx-usb");
    expect(next.clickDevice).toBeNull();
    expect(next.buses.main.channels).toEqual([0, 1]);
    expect(next.buses.click).toEqual({ channels: [2, 3], gain: 0.5 });
    expect(next.buses.aux1.channels).toEqual([0, 1]);
    expect(usesMixerPreset(next, onyx, profile)).toBe(true);
    expect(usesMixerPreset(config, onyx, profile)).toBe(false);
  });
});

describe("Onyx8 setup sheet", () => {
  // The Onyx8 has level knobs and no L-R assign switch, and its Mon send is pre-fader (manual items 23, 28, 29). A sheet that says to
  // turn the click strip up and deselect its assign would put the click in the PA.
  const sheet = mixerProfileFor("Onyx8")!.sheet.join("\n");

  it("keeps the click strip's level down and feeds the ears from the pre-fader Mon send", () => {
    expect(sheet).toContain("level knob fully down");
    expect(sheet).toContain("leave it unmuted");
    expect(sheet).toContain("The Mon send is pre-fader");
    expect(sheet).toContain("absent from both Main outputs");
  });

  it("names no control the Onyx8 lacks and no post-fader send", () => {
    expect(sheet).not.toMatch(/fader up|L-R assign off|assign off|post-fader/i);
  });

  it("warns that a USB switch replaces the strip's own input and records the mix on 7/8", () => {
    expect(sheet).toContain("instead of its own input");
    expect(sheet).toContain("USB inputs 7/8");
  });
});

describe("mixerRouteIssues", () => {
  const profile = mixerProfileFor("Onyx8")!;
  const ready = applyMixerPreset(DEFAULT_OUTPUTS, onyx, profile);

  it("is quiet when the preset is in use and the mixer is connected", () => {
    expect(mixerRouteIssues({ devices: [onyx], config: ready, outputChannels: 4, usesClick: true })).toEqual([]);
  });

  it("advises using a connected mixer that is not Main", () => {
    const issues = mixerRouteIssues({ devices: [speakers, onyx], config: DEFAULT_OUTPUTS, usesClick: true });
    expect(issues.map((issue) => issue.code)).toEqual(["mixer-not-main"]);
  });

  it("reports a missing mixer, a shared click and too few outputs", () => {
    expect(mixerRouteIssues({ devices: [speakers], config: ready, usesClick: true }).map((i) => i.code)).toEqual(["mixer-missing"]);
    const shared = { ...ready, buses: { ...ready.buses, click: { channels: [0, 1] as [number, number], gain: 1 } } };
    const issues = mixerRouteIssues({ devices: [onyx], config: shared, outputChannels: 2, usesClick: true });
    expect(issues.map((issue) => issue.code)).toEqual(["mixer-channels", "mixer-click-shared"]);
    expect(issues[1].text).toContain("USB 1/2");
    expect(mixerRouteIssues({ devices: [onyx], config: shared, outputChannels: 4, usesClick: false })).toEqual([]);
  });

  it("refuses the Bluetooth input as Main", () => {
    const config = { ...DEFAULT_OUTPUTS, deviceId: "onyx-bt", label: "Onyx" };
    const issues = mixerRouteIssues({ devices: [bluetooth, onyx], config, usesClick: false });
    expect(issues.map((issue) => issue.code)).toEqual(["mixer-bluetooth-main"]);
  });
});
