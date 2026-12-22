import { describe, expect, it } from "vitest";
import {
  ALL_FIELDS,
  emptyShowLog,
  parseShowLog,
  redact,
  relativeTime,
  SHOW_LOG_CAPACITY,
  SHOW_LOG_RATE,
  ShowLog,
  showReport,
} from "./show-log";

/** A log with a fixed salt, started at time 0. */
const fresh = (salt = "abcdefgh12345678") => new ShowLog({ ...emptyShowLog(0), salt });

describe("the show log", () => {
  it("gives a song the same alias each time, a different one in another log, and never its id", () => {
    const log = fresh();
    const id = "My Song — Ünïcode/Path";
    expect(log.alias(id)).toMatch(/^S[0-9a-z]{6}$/);
    expect(log.alias(id)).toBe(log.alias(id));
    expect(log.alias(id)).not.toBe(fresh("zzzzzzzz87654321").alias(id));
    expect(log.alias(id)).not.toBe(log.alias("Another song"));
  });

  it("keeps only the fields an event may carry, so a title, an error or a path never gets in", () => {
    const log = fresh();
    log.record("song", { song: "Insomnia", build: "x" } as never, 10);
    log.record("action", { action: "song.next", applied: false, count: 4 }, 20);
    log.record("action", { action: "rm -rf /" }, 30);
    log.record("midi-fault", { count: 2, song: "S123456" } as never, 40);
    log.record("start", { build: "C:\\Users\\eddie\\secret" }, 50);
    expect(log.data.events).toEqual([
      { t: 10, kind: "song" },
      { t: 20, kind: "action", action: "song.next", applied: false },
      { t: 40, kind: "midi-fault", count: 2 },
      { t: 50, kind: "start" },
    ]);
  });

  it("counts what comes too fast as one gap and never drops a mark", () => {
    const log = fresh();
    for (let i = 0; i < SHOW_LOG_RATE + 10; i++) log.record("midi-resync", {}, 100 + i);
    log.record("mark", {}, 200);
    log.record("play", {}, 1200);
    const kinds = log.data.events.map((e) => e.kind);
    expect(kinds.filter((k) => k === "midi-resync")).toHaveLength(SHOW_LOG_RATE);
    expect(log.data.events.find((e) => e.kind === "gap")).toEqual({ t: 200, kind: "gap", count: 10 });
    expect(kinds.slice(-3)).toEqual(["gap", "mark", "play"]);
  });

  it("drops the oldest events past its capacity and says how many", () => {
    const log = fresh();
    for (let i = 0; i < SHOW_LOG_CAPACITY + 5; i++) log.record("play", {}, i * 1000);
    expect(log.data.events).toHaveLength(SHOW_LOG_CAPACITY);
    expect(log.data.trimmed).toBe(5);
    expect(log.data.events[0].t).toBe(5000);
    expect(showReport(log.data)).toContain("5 earlier events were dropped");
  });

  it("reads back a saved log and refuses or cleans anything changed by hand", () => {
    const log = fresh();
    log.record("mark", {}, 5);
    expect(parseShowLog(JSON.stringify(log.data))).toEqual(log.data);
    expect(parseShowLog(null)).toBeNull();
    expect(parseShowLog("{not json")).toBeNull();
    expect(parseShowLog(JSON.stringify({ ...log.data, version: 2 }))).toBeNull();
    expect(parseShowLog(JSON.stringify({ ...log.data, salt: "../x" }))).toBeNull();
    const tampered = { ...log.data, events: [{ t: 1, kind: "mark", note: "secret" }, { t: 2, kind: "telemetry" }, { t: -1, kind: "play" }, "x"] };
    expect(parseShowLog(JSON.stringify(tampered))?.events).toEqual([{ t: 1, kind: "mark" }]);
  });
});

describe("the show report", () => {
  const sample = () => {
    const log = fresh();
    log.record("start", { build: "0.9.70 (abc1234)" }, 0);
    log.record("song", { song: log.alias("insomnia") }, 1000);
    log.record("play", {}, 2500);
    log.record("action", { action: "song.next" }, 61_000);
    log.record("action", { action: "section.jump", applied: false }, 62_000);
    log.record("midi-late", { count: 3, ms: 14 }, 63_000);
    log.record("mark", {}, 64_000);
    log.record("main-lost", {}, 65_000);
    log.record("song", { song: log.alias("insomnia") }, 3_700_000);
    return log;
  };

  it("lists every event with its time from the start, and counts a song's second time round", () => {
    const report = showReport(sample().data);
    expect(report).toContain("9 events over 1 h 02 min, with 1 mark.");
    expect(report).toContain("+00:00.0  App started, build 0.9.70 (abc1234)");
    expect(report).toMatch(/\+00:01\.0 {2}Song S[0-9a-z]{6} loaded\n/);
    expect(report).toContain("+01:01.0  Action: Next song");
    expect(report).toContain("+01:02.0  Action: Jump to section now, which did not apply");
    expect(report).toContain("3 MIDI commands late, the worst by 14 ms");
    expect(report).toContain("+01:04.0  Moment marked");
    expect(report).toContain("Main output lost");
    expect(report).toMatch(/\+1:01:40\.0 {2}Song S[0-9a-z]{6} loaded \(2nd time\)/);
  });

  it("counts the audio engine stopping as a connection", () => {
    const log = sample();
    log.record("audio-stopped", {}, 66_000);
    expect(showReport(log.data).split("\n").length).toBe(showReport(sample().data).split("\n").length + 1);
    const without = { ...ALL_FIELDS, connections: false };
    expect(showReport(log.data, without).split("\n").length).toBe(showReport(sample().data, without).split("\n").length);
  });

  it("leaves out the fields the performer took off, and says so", () => {
    const report = showReport(sample().data, { ...ALL_FIELDS, songs: false, actions: false, midi: false, connections: false });
    expect(report).toContain("Left out: song aliases, actions, MIDI timing, connections.");
    expect(report).not.toMatch(/S[0-9a-z]{6}/);
    expect(report).not.toContain("Action:");
    expect(report).not.toContain("late");
    expect(report).not.toContain("Main output");
    expect(report).toContain("Song loaded");
    expect(report).toContain("Moment marked");
  });

  it("formats times from tenths of a second up to hours", () => {
    expect(relativeTime(0)).toBe("+00:00.0");
    expect(relativeTime(59_999)).toBe("+00:59.9");
    expect(relativeTime(3_723_400)).toBe("+1:02:03.4");
  });
});

describe("redaction", () => {
  it("takes out links, emails, network addresses, Unicode paths and tokens", () => {
    const seeded = [
      "see https://example.com/a?token=1",
      "mail ëddie@exämple.co.za now",
      "port 192.168.1.20 and aa:bb:cc:dd:ee:ff",
      "file C:\\Users\\Ëddie\\Música\\set.json and /Users/eddie/Músic/set.json and ~/songs/a.wav",
      // Built at run time, so it does not look like a real key to a secret scanner.
      `key ${"tok_" + "Ab3".repeat(10)}`,
    ].join("\n");
    const out = redact(seeded);
    for (const secret of ["example.com", "ëddie@", "192.168", "aa:bb", "Ëddie", "/Users/eddie", "~/songs", "tok_"]) expect(out).not.toContain(secret);
    expect(out).toContain("[link removed]");
    expect(out).toContain("[email removed]");
    expect(out).toContain("[path removed]");
    expect(out).toContain("[token removed]");
  });

  it("leaves the report's own words, times, aliases and build alone", () => {
    const report = showReport(fresh().data);
    expect(redact(report)).toBe(report);
    expect(redact("+00:01.0  Song Sab12cd loaded, build 0.9.70 (5d6647bd)")).toBe("+00:01.0  Song Sab12cd loaded, build 0.9.70 (5d6647bd)");
  });
});
