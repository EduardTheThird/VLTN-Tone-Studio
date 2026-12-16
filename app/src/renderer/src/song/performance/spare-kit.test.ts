import { describe, expect, it } from "vitest";
import { BUS_NAMES, type OutputConfig } from "@/song/audio/outputs";
import { LAYOUT_LIMIT } from "@/song/audio/output-layouts";
import { CONTROL_SETUP_LIMIT, controlSetup } from "./control-setups";
import { readMidiConfiguration, type MidiConfiguration } from "./midi-configuration";
import { addSpareKit, buildSpareKit, parseSpareKit, spareCheck, spareKitFile, spareLayoutName, spareWorksheet } from "./spare-kit";

const buses = Object.fromEntries(BUS_NAMES.map((name, i) => [name, { channels: [i * 2, i * 2 + 1], gain: 1 }])) as OutputConfig["buses"];
const outputs: OutputConfig = { deviceId: "show-id", label: "Onyx8", clickDevice: { deviceId: "click-id", label: "Headphone amp" }, buses };
const midi: MidiConfiguration = {
  ...readMidiConfiguration(),
  output: { id: "port-7", name: "GP-180", transport: "system" },
  input: { id: "port-2", name: "Foot controller", transport: "system" },
  pedal: "gp180",
  sendCues: { on: true, outputId: "port-7" },
};
const kit = buildSpareKit(" Friday show ", outputs, midi, new Date("2026-12-16T10:00:00Z"));
const roundTrip = () => parseSpareKit(JSON.parse(spareKitFile(kit)));

describe("spare computer kit (spec 248)", () => {
  it("carries the outputs, ports by name, pedal and controls, and never Send cues or port ids", () => {
    expect(roundTrip()).toEqual(kit);
    expect(kit.name).toBe("Friday show");
    expect(kit.midi).toEqual({ output: { name: "GP-180", transport: "system" }, input: { name: "Foot controller", transport: "system" }, pedal: "gp180" });
    const text = spareKitFile(kit);
    expect(text).not.toContain("sendCues");
    expect(text).not.toContain("port-7");
    expect(kit.controls).toEqual(controlSetup("Friday show", midi));
  });

  it("refuses a newer kit, another file and bad parts with a reason", () => {
    const file = JSON.parse(spareKitFile(kit));
    expect(() => parseSpareKit({ ...file, format: "vltn-spare-kit-v2" })).toThrow(/newer version/);
    expect(() => parseSpareKit({ format: "setlist-midi-output-layout-v1" })).toThrow("Choose a spare computer kit saved from Tone Studio.");
    expect(() => parseSpareKit({ ...file, created: "soon" })).toThrow("The kit has no valid date.");
    expect(() => parseSpareKit({ ...file, midi: { ...file.midi, output: { name: "x", transport: "usb" } } })).toThrow("The kit has an invalid MIDI port.");
    expect(() => parseSpareKit({ ...file, outputs: { ...outputs, buses: {} } })).toThrow(/invalid devices, channels or gains/);
    expect(() => parseSpareKit({ ...file, controls: { ...file.controls, settings: { ...file.controls.settings, tempoChannel: 40 } } })).toThrow(/invalid settings/);
    expect(() => buildSpareKit("", outputs, midi)).toThrow(/1 to 48 characters/);
  });

  it("reads a kit with no click device, no ports and no pedal", () => {
    const bare = buildSpareKit("Bare", { ...outputs, clickDevice: null }, { ...midi, output: null, input: null, pedal: "" });
    const read = parseSpareKit(JSON.parse(spareKitFile(bare)));
    expect(spareCheck(read, { audio: [], midiOutputs: [], midiInputs: [] }).map(({ role }) => role)).toEqual(["Main audio"]);
    expect(spareWorksheet(read)).toContain("- Pedal: none chosen.");
  });

  it("checks each device by id, then by a name only one device has", () => {
    const rows = spareCheck(kit, {
      audio: [{ deviceId: "other", label: "Onyx8" }, { deviceId: "a", label: "Headphone amp" }, { deviceId: "b", label: "Headphone amp" }],
      midiOutputs: [{ id: "new-id", name: "GP-180", state: "connected" }],
      midiInputs: [{ id: "x", name: "Foot controller", state: "disconnected" }],
    });
    expect(rows.map(({ role, here, status }) => [role, here, status])).toEqual([
      ["Main audio", "Onyx8", "found"],
      ["Click audio", null, "several"],
      ["MIDI output", "GP-180", "found"],
      ["MIDI input", null, "missing"],
    ]);
    const defaults = spareCheck(buildSpareKit("Laptop", { ...outputs, deviceId: "", label: "", clickDevice: null }, { ...midi, output: { id: "b", name: "GP-180 BLE", transport: "bluetooth" }, input: null }), { audio: [], midiOutputs: [], midiInputs: [] });
    expect(defaults.map(({ status }) => status)).toEqual(["default", "pair first"]);
  });

  it("adds the layout and setup without applying them, replacing ones of the same name and keeping to the limits", () => {
    const first = addSpareKit(kit, [], []);
    expect(first.layouts.map(({ name }) => name)).toEqual([spareLayoutName(kit)]);
    expect(first.setups.map(({ name }) => name)).toEqual(["Friday show"]);
    expect(first.replaced).toEqual([]);
    const again = addSpareKit(kit, [{ name: "friday show (show computer)", config: outputs }], [{ ...kit.controls, name: "FRIDAY SHOW" }]);
    expect(again.layouts).toHaveLength(1);
    expect(again.setups).toHaveLength(1);
    expect(again.replaced).toEqual(["layout", "control setup"]);
    const fullLayouts = Array.from({ length: LAYOUT_LIMIT }, (_, i) => ({ name: `L${i}`, config: outputs }));
    expect(() => addSpareKit(kit, fullLayouts, [])).toThrow(`up to ${LAYOUT_LIMIT} can be saved`);
    const fullSetups = Array.from({ length: CONTROL_SETUP_LIMIT }, (_, i) => ({ ...kit.controls, name: `S${i}` }));
    expect(() => addSpareKit(kit, [], fullSetups)).toThrow(`up to ${CONTROL_SETUP_LIMIT} can be saved`);
  });

  it("writes a worksheet with each device to map, what stays behind and the cutover", () => {
    const sheet = spareWorksheet(kit);
    expect(sheet).toContain("| Main audio (Main 1-2, Aux 1 5-6, Aux 2 7-8) | Onyx8 |  |");
    expect(sheet).toContain("| Click audio (Click 3-4) | Headphone amp |  |");
    expect(sheet).toContain("| MIDI output | GP-180 |  |");
    expect(sheet).toContain("Send cues. It stays off on the spare until you turn it on.");
    expect(sheet).toContain("Two computers must never drive the rig at once.");
    expect(sheet).toContain("Made on 2026-12-16.");
  });
});
