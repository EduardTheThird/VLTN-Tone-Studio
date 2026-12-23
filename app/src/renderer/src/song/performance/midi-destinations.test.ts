import { describe, expect, it } from "vitest";
import { parseChart } from "./chart";
import { destinationProblems, type MidiDestination, resolveDestinations, roleFor, sanitizeDestinations, splitCues, splitDestination } from "./midi-destinations";
import { editableEvents, eventChart } from "./editor";
import { presetCueTarget } from "./pedal-preset-names";
import { songCues } from "./song-cues";

const lights: MidiDestination = { role: "lights", label: "Lights", port: { id: "p2", name: "UM-ONE", transport: "system" }, clock: false, send: true };
const port = (id: string, name: string, state = "connected") => ({ id, name, state });

describe("a cue's output", () => {
  it("reads the name before the command, and leaves a plain command to the main output", () => {
    expect(splitDestination(">lights pc 1 5")).toEqual({ role: "lights", command: "pc 1 5" });
    expect(splitDestination("> Lights  cc 1 7 100")).toEqual({ role: "lights", command: "cc 1 7 100" });
    expect(splitDestination("pc 1 5")).toEqual({ role: "main", command: "pc 1 5" });
    expect(splitDestination(">main pc 1 5")).toEqual({ role: "main", command: "pc 1 5" });
    expect(() => splitDestination(">all pc 1 5")).toThrow("one output");
    expect(() => splitDestination(">1 pc 1 5")).toThrow("starts with a letter");
    expect(() => splitDestination(">lights")).toThrow("Write the command after >lights");
  });

  it("marks timed, section and load cues in the chart, and keeps their text for editing", () => {
    const cues = parseChart('[00:10] {midi:>lights pc 1 5}\n{midi@load:>lights pc 1 0}\n{midi@section Chorus: >lights pc 1 7}\n[00:12] {midi:pc 1 9}');
    expect(cues.map(({ role, messages, trigger }) => ({ role, messages, trigger }))).toEqual([
      { role: "lights", messages: [[192, 0]], trigger: "load" },
      { role: "lights", messages: [[192, 7]], trigger: "section" },
      { role: "lights", messages: [[192, 5]], trigger: undefined },
      { role: undefined, messages: [[192, 9]], trigger: undefined },
    ]);
    expect(cues[2].tokens).toEqual([">lights pc 1 5"]);
  });

  it("refuses two outputs on one line, and a Before song command for a named output", () => {
    expect(() => parseChart("[00:10] {midi:>lights pc 1 5} {midi:pc 1 9}")).toThrow("Line 1: put commands for different MIDI outputs on separate lines.");
    expect(() => parseChart("{midi@prepare: >lights pc 1 5}")).toThrow("Before song commands go to the main output");
  });

  it("keeps named cues away from everything that serves the main output, and their words with the main cues", () => {
    const { cues, routed } = songCues("[00:10] Hello {midi:>lights pc 1 5}\n[00:12] {midi:pc 1 9}\n[00:14] {midi:>lights pc 1 6}", [], null);
    expect(cues.map(({ time, text, messages, role }) => ({ time, text, messages, role }))).toEqual([
      { time: 10, text: "Hello", messages: [], role: undefined },
      { time: 12, text: "", messages: [[192, 9]], role: undefined },
    ]);
    expect(routed.map(({ time }) => time)).toEqual([10, 14]);
  });

  it("writes the commands of one moment for two outputs on a line each, so an edited chart still plays", () => {
    const chart = "[00:10.00] Hello {midi:pc 1 9}\n[00:10.00] {midi:>lights pc 1 5}\n{midi@load: >lights pc 1 1}";
    const rows = editableEvents(chart, "", []);
    expect(rows.map(({ midi }) => midi)).toEqual(["pc 1 9\n>lights pc 1 5", "@load >lights pc 1 1"]);
    const written = eventChart(rows);
    expect(written).toBe(chart);
    expect(parseChart(written).map(({ role }) => role)).toEqual(["lights", undefined, "lights"]);
  });

  it("takes a macro after the name, and never names another output's cue after a pedal's preset", () => {
    const [cue] = parseChart("[00:10] {midi:>looper $REC}", [{ code: "REC", label: "Record", commands: ["cc 1 80 127", "cc 1 80 0"] }]);
    expect([cue.role, cue.messages]).toEqual(["looper", [[176, 80, 127], [176, 80, 0]]]);
    const recall = { messages: [[176, 0, 0], [192, 4]] };
    expect(presetCueTarget(recall, 1)).toMatchObject({ slot: 4 });
    expect(presetCueTarget({ ...recall, role: "lights" }, 1)).toBeNull();
  });

  it("hands back the same list when no cue is named, so older songs run on exactly what they had", () => {
    const cues = parseChart("[00:10] {midi:pc 1 5}");
    expect(splitCues(cues).main).toBe(cues);
  });
});

describe("the outputs of this computer", () => {
  it("reads back only usable ones, once each and three at most", () => {
    const many = ["lights", "looper", "synth", "extra"].map((role) => ({ role, label: "", port: null, clock: false, send: true }));
    expect(sanitizeDestinations([null, { role: "all" }, { role: "No!" }, ...many, many[0]]).map(({ role, label }) => [role, label])).toEqual([
      ["lights", "lights"],
      ["looper", "looper"],
      ["synth", "synth"],
    ]);
    expect(sanitizeDestinations([{ role: "lights", port: { id: "a", name: "b", transport: "bluetooth" }, clock: 1, send: "yes" }])).toEqual([
      { role: "lights", label: "lights", port: null, clock: false, send: false },
    ]);
    expect(sanitizeDestinations("x")).toEqual([]);
  });

  it("makes a name for cues from what the performer types", () => {
    expect(roleFor(" Stage Lights! ", [])).toBe("stage-lights");
    expect(() => roleFor("Lights", [lights])).toThrow("already called lights");
    expect(() => roleFor("123", [])).toThrow("starts with a letter");
    expect(() => roleFor("Main", [])).toThrow("can't be used");
  });

  it("finds the port by its ID or by a name only one port has, and never shares one", () => {
    const ports = [port("p1", "GP-180"), port("p9", "UM-ONE")];
    expect(resolveDestinations([lights], ports, "p1")[0].port?.id).toBe("p9");
    expect(resolveDestinations([lights], [port("p1", "GP-180")], "p1")[0]).toEqual({ port: null, reason: "UM-ONE is not connected." });
    expect(resolveDestinations([lights], ports, "p9")[0].reason).toBe("UM-ONE is already the main output. Give it a port of its own.");
    expect(resolveDestinations([lights, { ...lights, role: "looper", label: "Looper" }], ports, "")[1].reason).toBe("UM-ONE is already Lights. Give it a port of its own.");
    expect(resolveDestinations([{ ...lights, port: null }], ports, "")[0].reason).toBe("Choose its port.");
  });

  it("says what a song's cues need that is missing here", () => {
    const cues = parseChart("[00:10] {midi:>lights pc 1 5}\n[00:12] {midi:>lights pc 1 6}\n[00:14] {midi:>looper pc 1 1}\n[00:15] {midi:pc 1 1}");
    expect(destinationProblems(cues, [lights])).toEqual(["1 cue goes to >looper, and no MIDI output has that name here. Add it under More MIDI outputs."]);
    expect(destinationProblems(cues.slice(0, 2), [{ ...lights, send: false }])).toEqual(["2 cues go to >lights, and sending to Lights is off."]);
    expect(destinationProblems(cues.slice(0, 2), [{ ...lights, port: null }])[0]).toContain("Lights has no port here");
  });
});
