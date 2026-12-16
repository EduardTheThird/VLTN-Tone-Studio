// @vitest-environment node
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  behaviourTrace,
  canonicalJson,
  changedCapabilities,
  checkExceptions,
  reached,
  readShow,
  type Show,
} from "./behaviour-trace";

// The behaviour contract (spec 226). Each show in corpus/ is traced and compared with expected/<name>.json. After an intended change,
// run `UPDATE_CONTRACT=1 npx vitest run src/renderer/src/song/contract` and review the diff of expected/ like any other change.

const here = new URL(".", import.meta.url).pathname;
const read = (path: string) => JSON.parse(readFileSync(join(here, path), "utf8")) as unknown;
const version = (JSON.parse(readFileSync(join(here, "../../../../../package.json"), "utf8")) as { version: string }).version;
const shows = readdirSync(join(here, "corpus"))
  .filter((file) => file.endsWith(".json"))
  .sort()
  .map((file) => readShow(read(`corpus/${file}`)));

describe("behaviour contract", () => {
  const exceptions = checkExceptions(read("exceptions.json"), version);

  for (const entry of shows) {
    if (entry.kind !== "show") continue;
    const show = entry.show;
    it(`${show.name} decides what it decided before`, () => {
      const trace = behaviourTrace(show);
      const path = join(here, "expected", `${show.name}.json`);
      if (process.env.UPDATE_CONTRACT) writeFileSync(path, canonicalJson(trace));
      const expected = JSON.parse(readFileSync(path, "utf8")) as Record<string, unknown>;
      expect(changedCapabilities(expected, trace, show.name, exceptions)).toEqual([]);
    });
  }

  it("has a show for every expected trace, and a trace for every show", () => {
    const names = shows.flatMap((entry) => (entry.kind === "show" ? [entry.show.name] : []));
    expect(readdirSync(join(here, "expected")).sort()).toEqual(names.map((name) => `${name}.json`).sort());
  });
});

describe("reading the corpus", () => {
  const base = read("corpus/two-titles.json") as Show;

  it("opens a show written for a newer reader as a preview only", () => {
    expect(readShow({ ...base, format: 2 })).toEqual({ kind: "preview", format: 2, name: "two-titles" });
  });

  it("refuses a malformed show", () => {
    expect(() => readShow({ ...base, format: 0 })).toThrow("format number");
    expect(() => readShow({ ...base, songs: undefined })).toThrow("missing its name, source, songs or playlist");
    expect(() => readShow({ ...base, songs: [{ ...base.songs[0], tracks: [{ name: "x", bus: "monitor" }] }] })).toThrow("unknown bus");
    expect(() => readShow({ ...base, playlist: { ...base.playlist, overrides: [{ colour: "red" }, null, null] } })).toThrow("malformed entry override");
  });

  it("checks the playlist with the library's own guard", () => {
    const show = readShow(base);
    if (show.kind !== "show") throw new Error("expected a show");
    expect(() => behaviourTrace({ ...show.show, playlist: { ...show.show.playlist, songs: ["99999999-9999-4999-8999-999999999999"] } })).toThrow();
  });
});

describe("the trace", () => {
  const show = readShow(read("corpus/club-night.json"));
  if (show.kind !== "show") throw new Error("expected a show");

  it("does not depend on the order an object's keys were written in", () => {
    expect(canonicalJson({ b: 1, a: { d: [2, 1], c: 0 } })).toBe(canonicalJson({ a: { c: 0, d: [2, 1] }, b: 1 }));
    const reverse = (v: unknown): unknown =>
      Array.isArray(v) ? v.map(reverse) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).reverse().map(([k, x]) => [k, reverse(x)])) : v;
    const reordered = reverse(show.show) as Show;
    expect(canonicalJson(behaviourTrace(reordered))).toBe(canonicalJson(behaviourTrace(show.show)));
  });

  it("catches a changed trigger in the triggers and nowhere else", () => {
    const before = behaviourTrace(show.show);
    const songs = show.show.songs.map((song, i) => (i === 0 ? { ...song, options: { ...song.options, midiTrigger: { type: "pc", channel: 1, program: 6 } } } : song));
    const after = behaviourTrace({ ...show.show, songs });
    expect(changedCapabilities(before, after, show.show.name, [])).toEqual(["triggers"]);
  });

  it("catches a cue moved to another bus or time", () => {
    const before = behaviourTrace(show.show);
    const songs = show.show.songs.map((song, i) => (i === 0 ? { ...song, chart: song.chart!.replace("[00:40.00]", "[00:50.00]") } : song));
    expect(changedCapabilities(before, behaviourTrace({ ...show.show, songs }), show.show.name, [])).toEqual(["cues", "resume"]);
    const routed = show.show.songs.map((song, i) => (i === 0 ? { ...song, options: { ...song.options, trackBuses: {} } } : song));
    expect(changedCapabilities(before, behaviourTrace({ ...show.show, songs: routed }), show.show.name, [])).toEqual(["routing"]);
  });
});

describe("exceptions", () => {
  const exception = { show: "club-night", capability: "cues", reason: "Cue order changed on purpose.", until: "0.9.70" };

  it("covers one capability of one show until its version", () => {
    const list = checkExceptions([exception], "0.9.69");
    expect(changedCapabilities({ cues: 1, routing: 1 }, { cues: 2, routing: 2 }, "club-night", list)).toEqual(["routing"]);
    expect(changedCapabilities({ cues: 1 }, { cues: 2 }, "two-titles", list)).toEqual(["cues"]);
  });

  it("fails once its version is reached, and refuses one without a reason or a known capability", () => {
    expect(() => checkExceptions([exception], "0.9.70")).toThrow("expired at 0.9.70");
    expect(() => checkExceptions([{ ...exception, reason: "" }], "0.9.69")).toThrow("needs a show");
    expect(() => checkExceptions([{ ...exception, capability: "timing" }], "0.9.69")).toThrow("needs a show");
  });

  it("compares versions as dotted numbers", () => {
    expect(reached("0.9.70", "0.9.70")).toBe(true);
    expect(reached("0.10.0", "0.9.70")).toBe(true);
    expect(reached("0.9.68", "0.9.70")).toBe(false);
  });
});
