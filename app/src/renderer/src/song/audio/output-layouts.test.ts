import { beforeEach, describe, expect, it } from "vitest";
import { BUS_NAMES, type OutputConfig } from "./outputs";
import { LAYOUT_FILE_FORMAT, layoutFile, matchingOutput, parseLayoutFile, readLayouts, writeLayouts } from "./output-layouts";

const buses = Object.fromEntries(BUS_NAMES.map((name, i) => [name, { channels: [i * 2, i * 2 + 1], gain: 1 }])) as OutputConfig["buses"];
const config = (patch: Partial<OutputConfig> = {}): OutputConfig => ({ deviceId: "dev-1", label: "Interface", clickDevice: null, buses, ...patch } as OutputConfig);

describe("matchingOutput", () => {
  const devices = [{ deviceId: "dev-2", label: "Interface" }, { deviceId: "dev-3", label: "Phones" }];

  it("uses the same device, or the one device with the same name", () => {
    expect(matchingOutput({ deviceId: "dev-3", label: "Old name" }, devices)).toEqual(devices[1]);
    expect(matchingOutput({ deviceId: "dev-1", label: "Interface" }, devices)).toEqual(devices[0]);
  });

  it("finds nothing when the name is shared or missing, and keeps the system default", () => {
    expect(matchingOutput({ deviceId: "dev-1", label: "Interface" }, [...devices, { deviceId: "dev-4", label: "Interface" }])).toBeNull();
    expect(matchingOutput({ deviceId: "dev-9", label: "Gone" }, devices)).toBeNull();
    expect(matchingOutput({ deviceId: "", label: "" }, devices)).toEqual({ deviceId: "", label: "" });
  });
});

describe("saved output layouts", () => {
  beforeEach(() => localStorage.clear());

  it("reads back what was saved and drops damaged entries", () => {
    writeLayouts([{ name: "Club", config: config() }]);
    expect(readLayouts()).toEqual([{ name: "Club", config: config() }]);
    localStorage.setItem("setlist-midi.output-layouts.v1", JSON.stringify([
      { name: "Good", config: config() },
      { name: "Odd channels", config: config({ buses: { ...buses, [BUS_NAMES[0]]: { channels: [1, 3], gain: 1 } } as OutputConfig["buses"] }) },
      { name: "", config: config() },
      { name: "Loud", config: config({ buses: { ...buses, [BUS_NAMES[0]]: { channels: [0, 1], gain: 3 } } as OutputConfig["buses"] }) },
    ]));
    expect(readLayouts().map(({ name }) => name)).toEqual(["Good"]);
    localStorage.setItem("setlist-midi.output-layouts.v1", "not json");
    expect(readLayouts()).toEqual([]);
  });
});

describe("output layout files", () => {
  it("reads back an exported layout, trimming its name", () => {
    const layout = { name: "Club", config: config() };
    expect(parseLayoutFile(JSON.parse(layoutFile(layout)))).toEqual(layout);
    expect(parseLayoutFile({ ...JSON.parse(layoutFile(layout)), name: "  Club  " }).name).toBe("Club");
  });

  it("refuses other files and damaged layouts", () => {
    expect(() => parseLayoutFile({ format: "setlist-midi-controls-v1", name: "Club", config: config() })).toThrow(/output layout file exported/);
    expect(() => parseLayoutFile(null)).toThrow(/output layout file exported/);
    expect(() => parseLayoutFile({ format: LAYOUT_FILE_FORMAT, name: "Loud", config: config({ buses: { ...buses, [BUS_NAMES[0]]: { channels: [0, 1], gain: 3 } } as OutputConfig["buses"] }) }))
      .toThrow(/invalid devices, channels or gains/);
    expect(() => parseLayoutFile({ format: LAYOUT_FILE_FORMAT, name: " ", config: config() })).toThrow(/invalid/);
  });
});
