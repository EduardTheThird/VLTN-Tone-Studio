import { beforeEach, describe, expect, it } from "vitest";
import { MIDI_CONFIG_KEY, readMidiConfiguration, type PortChoice } from "./midi-configuration";
import {
  clearOwned,
  clearRole,
  destinationProblems,
  endpointChaseKey,
  planRoutes,
  resolveDestination,
  sanitizeDestinations,
  simulateDelivery,
  splitDestination,
  type MidiDestination,
  type RoutedItem,
} from "./midi-destinations";

const port = (id: string, name = id): PortChoice => ({ id, name, transport: "system" });
const main = port("usb-gp180", "GP-180");
const lights: MidiDestination = { role: "lights", label: "Lights", port: port("usb-lights", "Lights interface"), clock: false };
const item = (role: string, at: number, owner = "song", bytes = [0xc0, 1]): RoutedItem => ({ role, at, bytes, owner });

describe("splitDestination", () => {
  it("sends a cue with no role to the main output", () => {
    expect(splitDestination("pc 1 5")).toEqual({ role: "main", command: "pc 1 5" });
  });

  it("reads a role in front of the command", () => {
    expect(splitDestination(">lights pc 1 5")).toEqual({ role: "lights", command: "pc 1 5" });
    expect(splitDestination("> Looper cc 2 80 127")).toEqual({ role: "looper", command: "cc 2 80 127" });
  });

  it("refuses a cue for every destination at once", () => {
    expect(() => splitDestination(">all pc 1 5")).toThrow("A cue goes to one destination");
  });

  it("explains a bad role or a missing command", () => {
    expect(() => splitDestination(">2nd pc 1 5")).toThrow("starts with a letter");
    expect(() => splitDestination(">lights")).toThrow("Write the command after >lights");
  });
});

describe("sanitizeDestinations", () => {
  it("keeps good entries and drops the rest", () => {
    expect(
      sanitizeDestinations([
        { role: "main", label: "x", port: null },
        { role: "Bad Role", label: "x", port: null },
        { role: "lights", label: "  Lights  ", port: { id: "a", name: "A", transport: "system", extra: 1 }, clock: "yes" },
      ]),
    ).toEqual([{ role: "lights", label: "Lights", port: { id: "a", name: "A", transport: "system" }, clock: false }]);
  });

  it("starts with two wired destinations: one besides the main output, and no Bluetooth", () => {
    const kept = sanitizeDestinations([
      { role: "lights", label: "Lights", port: { id: "b", name: "B", transport: "bluetooth" } },
      { role: "looper", label: "Looper", port: null },
    ]);
    expect(kept).toEqual([{ role: "lights", label: "Lights", port: null, clock: false }]);
    expect(sanitizeDestinations("nope")).toEqual([]);
  });

  it("is read with the MIDI setup, and an older setup has none", () => {
    localStorage.setItem(MIDI_CONFIG_KEY, JSON.stringify({ preset: "cues" }));
    expect(readMidiConfiguration().destinations).toEqual([]);
    localStorage.setItem(MIDI_CONFIG_KEY, JSON.stringify({ destinations: [lights] }));
    expect(readMidiConfiguration().destinations).toEqual([lights]);
  });
});

describe("resolveDestination", () => {
  it("never sends a missing device's cues to another port", () => {
    expect(resolveDestination("lights", main, [{ ...lights, port: null }])).toEqual({ role: "lights", port: null, reason: "Lights has no output on this computer. Its cues are held." });
    expect(resolveDestination("looper", main, [lights])).toMatchObject({ port: null, reason: expect.stringContaining("No destination is named looper") });
    expect(resolveDestination("main", null, [lights])).toMatchObject({ port: null });
    expect(resolveDestination("lights", main, [lights])).toEqual({ role: "lights", port: lights.port });
  });
});

describe("destinationProblems", () => {
  it("refuses clock to two destinations", () => {
    const [problem] = destinationProblems(main, [{ ...lights, clock: true }], true);
    expect(problem).toEqual({ tone: "stop", text: "Clock goes to the main output and Lights. Send it to one destination, or the tempo doubles where they meet." });
  });

  it("says when two names share one port", () => {
    expect(destinationProblems(main, [{ ...lights, port: main }])).toEqual([
      { tone: "note", text: "Lights and the main output share GP-180. Their messages go out in turn on one link." },
    ]);
  });

  it("asks for an output for a destination with none", () => {
    expect(destinationProblems(main, [{ ...lights, port: null }])[0]).toMatchObject({ tone: "stop" });
    expect(destinationProblems(main, [lights])).toEqual([]);
  });
});

describe("routes", () => {
  it("keys state by port and channel, so channel 1 on two ports is two pedals", () => {
    expect(endpointChaseKey("usb-gp180", 1)).not.toBe(endpointChaseKey("usb-lights", 1));
  });

  it("gives each port its own queue and holds cues with nowhere to go", () => {
    const plan = planRoutes([item("lights", 20), item("main", 10), item("looper", 5), item("main", 10, "song", [0xb0, 7, 100])], main, [lights]);
    expect(plan.queues.get("usb-gp180")!.map((i) => [i.at, i.bytes[0]])).toEqual([[10, 0xc0], [10, 0xb0]]);
    expect(plan.queues.get("usb-lights")!.map((i) => i.at)).toEqual([20]);
    expect(plan.held.map(({ item }) => item.role)).toEqual(["looper"]);
  });

  it("puts two names on one port into one queue, in time order", () => {
    const plan = planRoutes([item("lights", 30), item("main", 10), item("lights", 20)], main, [{ ...lights, port: main }]);
    expect([...plan.queues.keys()]).toEqual(["usb-gp180"]);
    expect(plan.queues.get("usb-gp180")!.map((i) => [i.role, i.at])).toEqual([["main", 10], ["lights", 20], ["lights", 30]]);
  });

  it("clears one destination without touching the other", () => {
    const plan = planRoutes([item("main", 10), item("lights", 20)], main, [lights]);
    const cleared = clearRole(plan, "lights");
    expect(cleared.queues.get("usb-lights")).toEqual([]);
    expect(cleared.queues.get("usb-gp180")).toHaveLength(1);
  });

  it("clears only the owner's work on every route", () => {
    const plan = planRoutes([item("main", 10, "song"), item("lights", 20, "song"), item("lights", 30, "show")], main, [lights]);
    const cleared = clearOwned(plan, "song");
    expect(cleared.queues.get("usb-gp180")).toEqual([]);
    expect(cleared.queues.get("usb-lights")!.map((i) => i.owner)).toEqual(["show"]);
  });
});

describe("simulateDelivery", () => {
  beforeEach(() => localStorage.clear());

  it("lets one stalled adapter delay only its own cues", () => {
    const items = Array.from({ length: 10 }, (_, i) => [item("main", i * 100), item("lights", i * 100)]).flat();
    const plan = planRoutes(items, main, [lights]);
    const results = simulateDelivery(plan, { stalls: { "usb-lights": { from: 150, to: 600 } } });
    const guitar = results.filter((r) => r.role === "main");
    const light = results.filter((r) => r.role === "lights");
    expect(guitar.every((r) => r.sentAt === r.at)).toBe(true);
    expect(light.filter((r) => r.sentAt === null).map((r) => r.at)).toEqual([200, 300]);
    expect(light.find((r) => r.at === 400)!.sentAt).toBe(600);
    expect(light.find((r) => r.at === 700)!.sentAt).toBe(700);
  });

  it("sends messages that share a link one after another", () => {
    const plan = planRoutes([item("main", 0), item("lights", 0), item("lights", 0)], main, [{ ...lights, port: main }]);
    expect(simulateDelivery(plan, { perMessageMs: 1 }).map((r) => r.sentAt)).toEqual([0, 1, 2]);
  });
});
