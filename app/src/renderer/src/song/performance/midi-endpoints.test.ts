import { describe, expect, it, vi } from "vitest";
import { endpointLines, readEndpoints, type EndpointPort, type EndpointSnapshot } from "./midi-endpoints";

const port = (name: string, manufacturer = "Valeton", state = "connected", connection = "closed") => ({ name, manufacturer, state, connection }) as unknown as MIDIPort;
const access = (inputs: MIDIPort[], outputs: MIDIPort[], sysexEnabled = true) =>
  ({
    sysexEnabled,
    inputs: new Map(inputs.map((p, i) => [`in${i}`, p])),
    outputs: new Map(outputs.map((p, i) => [`out${i}`, p])),
  }) as unknown as MIDIAccess;
const granted = (state: string) => ({ query: vi.fn(async () => ({ state })) });

describe("readEndpoints", () => {
  it("reports no Web MIDI without asking anything", async () => {
    expect(await readEndpoints({}, true)).toEqual({ webmidi: false, permission: "unknown", sysex: null, inputs: null, outputs: null });
  });
  it("never asks for permission in a browser that has not granted it", async () => {
    const requestMIDIAccess = vi.fn();
    const snapshot = await readEndpoints({ requestMIDIAccess, permissions: granted("prompt") }, false);
    expect(requestMIDIAccess).not.toHaveBeenCalled();
    expect(snapshot).toMatchObject({ webmidi: true, permission: "prompt", inputs: null, outputs: null });
  });
  it("lists the ports once the browser granted MIDI, and on the desktop app", async () => {
    const requestMIDIAccess = vi.fn(async () => access([port("GP-180 MIDI")], [port("GP-180 MIDI", "")]));
    for (const [desktop, permissions] of [[false, granted("granted")], [true, undefined]] as const) {
      const snapshot = await readEndpoints({ requestMIDIAccess, permissions }, desktop);
      expect(snapshot.permission).toBe("granted");
      expect(snapshot.sysex).toBe(true);
      expect(snapshot.outputs).toEqual([{ name: "GP-180 MIDI", manufacturer: "", state: "connected", connection: "closed" }]);
    }
  });
  it("treats a failed request as denied instead of throwing", async () => {
    const requestMIDIAccess = vi.fn(async () => {
      throw new Error("SecurityError");
    });
    const snapshot = await readEndpoints({ requestMIDIAccess, permissions: { query: vi.fn(async () => Promise.reject(new Error("no"))) } }, true);
    expect(snapshot).toMatchObject({ webmidi: true, permission: "denied", inputs: null });
  });
});

const snapshot = (inputs: EndpointPort[] | null, outputs: EndpointPort[] | null, patch: Partial<EndpointSnapshot> = {}): EndpointSnapshot => ({
  webmidi: true,
  permission: "granted",
  sysex: true,
  inputs,
  outputs,
  ...patch,
});
const p = (name: string, manufacturer = "Valeton"): EndpointPort => ({ name, manufacturer, state: "connected", connection: "open" });

describe("endpointLines", () => {
  it("pairs inputs and outputs by name and notes a maker the system did not report", () => {
    const text = endpointLines(snapshot([p("GP-180 MIDI")], [p("GP-180 MIDI", ""), p("IAC Bus 1", "Apple")]), { portName: "GP-180 MIDI", replied: true }).join("\n");
    expect(text).toContain('Outputs (2):');
    expect(text).toContain('"GP-180 MIDI": maker not reported; connected, open; input with the same name: yes');
    expect(text).toContain('"IAC Bus 1": Apple; connected, open; input with the same name: no');
    expect(text).toContain('Inputs (1):');
    expect(text).toContain('Pedal reply: heard on "GP-180 MIDI"');
  });
  it("warns when two ports share a name, so a port chosen by name is ambiguous", () => {
    const text = endpointLines(snapshot([], [p("USB MIDI"), p("USB MIDI")]), { portName: null, replied: false }).join("\n");
    expect(text).toContain('2 outputs share the name "USB MIDI"');
  });
  it("keeps a silent listed port apart from its cause and never blames MIDI 2.0", () => {
    const text = endpointLines(snapshot([p("GP-5")], [p("GP-5")]), { portName: "GP-5", replied: false }).join("\n");
    expect(text).toContain('none heard on "GP-5" (a listed port can still be held by another app)');
    expect(text).toContain("MIDI 2.0 negotiation: not exposed to the app");
    expect(text).not.toMatch(/MIDI 2\.0 (driver|caused|is why)/);
  });
  it("leaves the pedal reply out where the app has no editor connection", () => {
    expect(endpointLines(snapshot([], [])).join("\n")).not.toContain("Pedal reply");
  });
  it("says why the ports are not listed, and stops at an unavailable Web MIDI", () => {
    expect(endpointLines(snapshot(null, null, { permission: "prompt", sysex: null }), { portName: null, replied: false }).join("\n")).toContain(
      "Ports: not listed (the app would have to ask for MIDI permission first)",
    );
    expect(endpointLines(snapshot(null, null, { webmidi: false }), { portName: null, replied: false })).toEqual(["MIDI endpoints:", "  Web MIDI: unavailable in this window"]);
  });
});
