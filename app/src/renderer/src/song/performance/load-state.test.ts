import { describe, expect, it } from "vitest";
import { parseChart } from "./chart";
import { loadStateCues, SentState, switchControllers } from "./load-state";
import { computeChaseState } from "./midi-chase";

const none = new Set<string>();
const chase = (chart: string, position: number) => {
  const cues = parseChart(chart);
  return computeChaseState([...loadStateCues(cues, none), ...cues], position).map((message) => message.bytes);
};

describe("loadStateCues", () => {
  it("gives a place before the first timed cue the patch the song loaded with", () => {
    const chart = "{midi@load: pc 1 5}\n[00:20] {midi:pc 1 9}";
    expect(chase(chart, 0)).toEqual([[192, 5]]);
    expect(chase(chart, 10)).toEqual([[192, 5]]);
    expect(chase(chart, 30)).toEqual([[192, 9]]);
  });

  it("keeps a bank select with its program change", () => {
    const chart = "{midi@load: cc 1 0 1}\n{midi@load: pc 1 5}\n[00:20] {midi:pc 1 9}";
    expect(chase(chart, 0)).toEqual([[176, 0, 1], [192, 5]]);
  });

  it("leaves out a patch nothing else changes, other channels, switches and one-shot commands", () => {
    expect(loadStateCues(parseChart("{midi@load: pc 1 5}\n[00:20] {midi:cc 1 7 90}"), none)).toEqual([]);
    expect(loadStateCues(parseChart("{midi@load: pc 1 5}\n[00:20] {midi:pc 2 9}"), none)).toEqual([]);
    expect(loadStateCues(parseChart("{midi@load: cc 1 80 127}\n[00:20] {midi:cc 1 80 127}"), none)).toEqual([]);
    expect(loadStateCues(parseChart("{nochase}{midi@load: pc 1 5}\n[00:20] {midi:pc 1 9}"), none)).toEqual([]);
  });

  it("puts back a controller that the song moves", () => {
    expect(chase("{midi@load: cc 1 7 100}\n[00:20] {midi:cc 1 7 40}", 0)).toEqual([[176, 7, 100]]);
  });
});

describe("switchControllers", () => {
  const switches = (chart: string) => [...switchControllers(parseChart(chart))];
  it("tells a switch from an effect that stays on", () => {
    expect(switches("[00:10] {midi:cc 1 30 127}\n[00:10.50] {midi:cc 1 30 0}")).toEqual(["c0:30"]);
    // On for a whole chorus: a pause must leave it on.
    expect(switches("[00:10] {midi:cc 1 30 127}\n[00:40] {midi:cc 1 30 0}")).toEqual([]);
    // Once a switch, once an effect left on: it can't be told, so it is left alone.
    expect(switches("[00:10] {midi:cc 1 30 127}\n[00:10.50] {midi:cc 1 30 0}\n[00:20] {midi:cc 1 30 127}")).toEqual([]);
  });
});

describe("SentState", () => {
  const switches = new Set(["c0:30"]);
  it("knows what has been replaced, and treats a cleared message as unknown", () => {
    const state = new SentState();
    expect(state.replaced([192, 5])).toBe(false);
    state.note([192, 5], 0);
    expect(state.replaced([192, 5])).toBe(false);
    state.note([192, 9], 100);
    expect(state.replaced([192, 5])).toBe(true);
    state.note([192, 5], 500);
    state.cleared(400, switches);
    expect(state.replaced([192, 5])).toBe(true);
  });

  it("releases a switch that was pressed and not let go, once", () => {
    const state = new SentState();
    state.note([176, 30, 127], 100);
    state.note([176, 30, 0], 600);
    expect(state.cleared(300, switches)).toEqual([[176, 30, 0]]);
    expect(state.cleared(300, switches)).toEqual([]);
    state.note([176, 30, 127], 700);
    // Never reached the pedal.
    expect(state.cleared(650, switches)).toEqual([]);
    state.note([176, 30, 127], 700);
    state.note([176, 30, 0], 800);
    expect(state.cleared(900, switches)).toEqual([]);
    state.note([176, 31, 127], 900);
    expect(state.cleared(950, switches)).toEqual([]);
  });
});
