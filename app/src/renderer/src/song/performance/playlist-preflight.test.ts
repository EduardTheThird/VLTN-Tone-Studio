import { automaticRhythmSettings, suggestRhythmAutomation } from "./rhythm-automation";
import { describe, expect, it } from "vitest";
import { playlistPreflight } from "./playlist-preflight";
import type { LibraryPreflightSong } from "@shared/song-library";
import type { BenchResult } from "./bench-result";
import { buildCueSheet } from "./cue-sheet";
import { parseSections } from "./sections";
import { songCues } from "./song-cues";
const config = { tempoOnStart: true, tempoChannel: 16, outputName: "GP-180", pedals: [{ name: "TimeLine", channel: 1 }] };
const saved: LibraryPreflightSong = {
  id: "one",
  errors: [],
  song: {
    id: "one",
    title: "Opening",
    artist: "",
    sourceName: "song",
    duration: 10,
    audio: [{ name: "source", sampleRate: 44100, frames: 441000, channels: 1 }],
    settings: { ":bpm": "120", ":options": '{"tempoSource":"manual","analysis":{"audioId":"x","version":1}}', "": "[00:01] {midi:pc 1 2}" },
    updated: "",
  },
};
it("preserves repeated entries and reports missing songs without changing cues", () => {
  const before = JSON.stringify(saved);
  const result = playlistPreflight(["one", "lost", "one"], [saved], config);
  expect(result.map((r) => r.entry)).toEqual([1, 2, 3]);
  expect(result[1].errors.length).toBe(1);
  expect(result[0].warnings).toEqual([]);
  expect(JSON.stringify(saved)).toBe(before);
});
it("reports malformed charts, incompatible BPM and conflicting clock settings per song", () => {
  const song = { ...saved.song!, settings: { ":bpm": "35", ":options": '{"clock":true}', "": "[00:00] {midi:pc 1}" } };
  const [result] = playlistPreflight(["one"], [{ ...saved, song }], config);
  expect(result.errors.join(" ")).toContain("40–300");
  expect(result.errors.join(" ")).toContain("Chart cannot play");
  expect(result.warnings.join(" ")).toContain("alongside automatic tempo");
});
it("reuses cue/channel warnings and checks actual playback track duration", () => {
  const song = {
    ...saved.song!,
    duration: 999,
    settings: { ":bpm": "120", "": "[00:12] {label:TimeLine: Recall} {midi:pc 2 3}\n[00:00] {midi:note 1 60 100}" },
  };
  const [result] = playlistPreflight(["one"], [{ ...saved, song }], config);
  expect(result.warnings.join(" ")).toContain("beyond the 10.00");
  expect(result.warnings.join(" ")).toContain("no later note-off");
});

it("uses the first playback stem in player order, not the longest track or metadata duration", () => {
  const song = {
    ...saved.song!,
    audio: [
      ...saved.song!.audio,
      { name: "vocals", sampleRate: 44100, frames: 882000, channels: 1 },
      { name: "drums", sampleRate: 44100, frames: 220500, channels: 1 },
    ],
    settings: { ":bpm": "120", "": "[00:08] {midi:pc 1 2}" },
  };
  const [result] = playlistPreflight(["one"], [{ ...saved, song }], config);
  expect(result.warnings.join(" ")).toContain("beyond the 5.00");
  expect(result.warnings.join(" ")).toContain("different lengths");
});

it("checks the tempo the song plays at, and whether its speed render is ready", () => {
  const song = { ...saved.song!, settings: { ":bpm": "100", ":options": '{"speed":0.7,"tempoSource":"manual","analysis":{}}', "": "" } };
  const [slow] = playlistPreflight(["one"], [{ ...saved, song }], config);
  // 100 BPM at 70% is 70 BPM, which is inside the pedal range, so only the render warns
  expect(slow.errors).toEqual([]);
  const [warned] = playlistPreflight(["one"], [{ ...saved, song }], { ...config, renderReady: () => false });
  expect(warned.warnings.join(" ")).toContain("not rendered in advance");
  const [ready] = playlistPreflight(["one"], [{ ...saved, song }], { ...config, renderReady: () => true });
  expect(ready.warnings.join(" ")).not.toContain("not rendered in advance");
  // The first two songs are warnings, since the first renders as it loads and the second is prepared next; later songs are noted
  const three = [saved, { ...saved, id: "two" }, { ...saved, id: "three" }].map((e) => ({ ...e, song: { ...song } }));
  const checks = playlistPreflight(["one", "two", "three"], three, { ...config, renderReady: () => false });
  expect(checks[0].warnings.join(" ")).toContain("not rendered in advance");
  expect(checks[1].warnings.join(" ")).toContain("not rendered in advance");
  expect(checks[2].warnings).toEqual([]);
  expect(checks[2].notes.join(" ")).toContain("not rendered in advance");
  const fast = { ...saved.song!, settings: { ":bpm": "250", ":options": '{"speed":1.5,"tempoSource":"manual","analysis":{}}', "": "" } };
  const [result] = playlistPreflight(["one"], [{ ...saved, song: fast }], config);
  expect(result.errors.join(" ")).toContain("375 BPM");
});

it("refuses a song whose macro is missing, and names the MIDI file when the file is damaged", () => {
  const withSettings = (settings: Record<string, string>) => playlistPreflight(["one"], [{ ...saved, song: { ...saved.song!, settings } }], config)[0];
  expect(withSettings({ ":bpm": "120", "": "[00:01] {midi:$NOPE}" }).errors).toEqual([expect.stringMatching(/^Chart cannot play: Unknown macro \$NOPE/)]);
  const broken = JSON.stringify({ midiFile: { name: "broken.mid", data: btoa("nope") } });
  expect(withSettings({ ":bpm": "120", ":options": broken, "": "[00:01] {midi:pc 1 1}" }).errors).toEqual([
    expect.stringMatching(/^MIDI file cannot play: broken\.mid:/),
  ]);
  const macros = [{ code: "NOPE", label: "Nope", commands: ["pc 1 1"] }];
  const known = { ...saved, song: { ...saved.song!, settings: { ":bpm": "120", "": "[00:01] {midi:$NOPE}" } } };
  expect(playlistPreflight(["one"], [known], { ...config, macros })[0].errors).toEqual([]);
});

it("warns about a playlist song whose MIDI trigger another song shares, or a remote action answers", () => {
  const trigger = { type: "pc" as const, channel: 1, program: 4 };
  const songs = [
    { id: "one", title: "Opening", trigger },
    { id: "two", title: "Second", trigger },
  ];
  const [shared] = playlistPreflight(["one"], [saved], { ...config, songs });
  expect(shared.warnings).toContain("Its MIDI trigger is also used by Second. The first song in the library loads for that message.");
  const bindings = [{ action: "section.next" as const, source: "midi" as const, match: { status: 0xc0, channel: 1, data1: 4 } }];
  const [bound] = playlistPreflight(["one"], [saved], { ...config, songs: [songs[0]], bindings });
  expect(bound.warnings.join(" ")).toContain("A remote action answers its MIDI trigger (Ch 1 · Program 4), so the song does not load from it.");
  // A song with no trigger, or with one nothing else shares, gets no trigger warning.
  expect(playlistPreflight(["one"], [saved], { ...config, songs: [{ id: "one", title: "Opening", trigger: null }] })[0].warnings).toEqual([]);
});

it("warns about a 120 BPM that may be the old default, and about a song not analysed yet", () => {
  const song = { ...saved.song!, settings: { ":bpm": "120", "": "[00:01] {midi:pc 1 2}" } };
  const [result] = playlistPreflight(["one"], [{ ...saved, song }], config);
  expect(result.warnings).toEqual([
    "BPM may be the old 120 default. Open the song to detect it, or confirm the tempo.",
    "Song not analysed yet. Open it once so its tempo, key and parts are worked out.",
  ]);
});

it("does not warn about a 120 BPM the performer set", () => {
  const song = { ...saved.song!, settings: { ":bpm": "120", ":options": '{"tempoSource":"tap","analysis":{}}', "": "[00:01] {midi:pc 1 2}" } };
  const [result] = playlistPreflight(["one"], [{ ...saved, song }], config);
  expect(result.warnings).toEqual([]);
});

it("previews fresh-load preparation for each repeated entry, with effective tempo and grouped waits", () => {
  const song = {
    ...saved.song!,
    settings: {
      ":bpm": "100",
      ":options": JSON.stringify({ speed: 1.4, tempoSource: "manual", analysis: {}, preparation: { settleMs: 100, commandGapMs: 200 } }),
      "": "[00:00] {midi:cc 1 0 2} {midi:pc 1 4}\n{midi@prepare-once wait=0.5:$INIT}",
    },
  };
  const before = JSON.stringify(song);
  const results = playlistPreflight(["one", "one"], [{ ...saved, song }], {
    ...config, preparationDefaults: { enabled: true, settleMs: 1000, openingPresets: true },
    macros: [{ code: "INIT", label: "Init", commands: ["cc 3 20 1", "cc 3 21 0"] }],
  });
  expect(results[0].preparation?.totalWaitMs).toBe(900);
  expect(results[0].preparation).toEqual(results[1].preparation);
  expect(results[0].preparation?.steps.filter((step) => step.kind === "send").map((step) => step.commands.map((command) => command.bytes))).toEqual([
    [
      [176, 0, 2],
      [192, 4],
    ],
    [
      [178, 20, 1],
      [178, 21, 0],
    ],
    [
      [191, 73, 1],
      [191, 74, 12],
    ],
  ]);
  expect(JSON.stringify(song)).toBe(before);
});
it("reports disabled preparation with explicit commands, including when disabled in defaults", () => {
  const song = { ...saved.song!, settings: { ...saved.song!.settings, "": "{midi@prepare:pc 1 5}" } };
  const defaults = { enabled: false, settleMs: 100, openingPresets: true };
  const [result] = playlistPreflight(["one"], [{ ...saved, song }], { ...config, preparationDefaults: defaults });
  expect(result.errors).toEqual([]);
  expect(result.warnings.join(" ")).toContain("commands will be skipped");
  expect(result.preparation).toBeUndefined();
  const disabled = { ...song, settings: { ...song.settings, "": "" } };
  expect(playlistPreflight(["one"], [{ ...saved, song: disabled }], { ...config, preparationDefaults: defaults })[0].preparation).toBeUndefined();
});
it("uses trimmed beginning, global pre-roll, section presets and current preparation defaults", () => {
  const song = {
    ...saved.song!,
    settings: {
      ":bpm": "120",
      ":options": JSON.stringify({
        trimStart: 4,
        tempoSource: "manual",
        analysis: {},
        sections: [{ id: "s", name: "Verse", start: 3, end: 8, mode: "continue" }],
      }),
      "": "{midi@section Verse:pc 1 7}\n{midi@prepare-beginning wait=0.4:cc 3 10 1}",
    },
  };
  const [result] = playlistPreflight(["one"], [{ ...saved, song }], {
    ...config,
    leadInDefaults: { preRollBeats: 2, countInBars: 0, startDelay: 0 },
    preparationDefaults: { enabled: true, settleMs: 200, commandGapMs: 100, openingPresets: true },
  });
  expect(result.preparation?.totalWaitMs).toBe(800);
  expect(result.preparation?.steps.filter((step) => step.kind === "send")[0].commands[0].bytes).toEqual([192, 7]);
});
it("flags early trigger actions and conflicting recalls, and handles songs with no audio without aborting the playlist", () => {
  const song = { ...saved.song!, settings: { ...saved.song!.settings, "": "[00:00] {midi:pc 2 0}\n{midi@prepare:pc 2 3}\n{midi@prepare:cc 2 80 127}" } };
  const [result, missing] = playlistPreflight(
    ["one", "empty"],
    [
      { ...saved, song },
      { id: "empty", errors: [], song: { ...song, audio: [] } },
    ],
    { ...config, preparationDefaults: { enabled: true, settleMs: 1000, openingPresets: true }, pedals: [{ name: "BOSS RC-10R", channel: 2, triggers: [[2, 80]] }] },
  );
  expect(result.warnings.join(" ")).toContain("last recall wins");
  expect(result.warnings.join(" ")).toContain("matching a configured trigger");
  expect(missing.errors).toContain("Song has no playable audio tracks.");
});

it("includes current managed RC-10R memory and native tempo, with the minimum memory loading wait", () => {
  const input = {
    key: "one",
    title: "Opening",
    duration: 10,
    settings: {
      ":bpm": "140",
      ":options": JSON.stringify({
        rhythmExport: { version: 1, bpm: 140, meter: "4/4", parts: {} },
        sections: [{ id: "v", name: "Verse", start: 0, end: 10, mode: "continue" }],
        speed: 1.1,
      }),
      "": "",
    },
  };
  const draft = suggestRhythmAutomation(input, 6);
  const song = {
    ...saved.song!,
    settings: {
      ...input.settings,
      ":options": JSON.stringify({
        ...JSON.parse(input.settings[":options"]),
        rhythmAutomation: automaticRhythmSettings(input, draft, { channel: 2, start: 80, division: 81, fill: 82, stop: 83 }),
      }),
    },
  };
  const [result] = playlistPreflight(["one"], [{ ...saved, song }], { ...config, preparationDefaults: { enabled: true, settleMs: 0, openingPresets: true } });
  expect(result.errors).toEqual([]);
  const sends = result.preparation?.steps.filter((step) => step.kind === "send");
  expect(sends?.map((step) => step.commands.map((command) => command.bytes))).toEqual([
    [[193, 5]],
    [
      [191, 73, 1],
      [191, 74, 26],
    ],
  ]);
  expect(result.preparation?.totalWaitMs).toBe(250);
});

it("separates arrangement advice and accounts for prepared presets using saved trims and pre-roll", () => {
  const song = {
    ...saved.song!,
    settings: {
      ":bpm": "120",
      ":options": JSON.stringify({
        trimStart: 4,
        trimEnd: 8,
        preRollBeats: 2,
        tempoSource: "manual",
        analysis: {},
        preparation: { enabled: true },
        sections: [{ id: "v", name: "Verse", start: 0, end: 10, mode: "continue" }],
      }),
      "": "[00:00] {midi:pc 1 3}\n[00:03] {midi:cc 3 10 64}",
    },
  };
  const [result] = playlistPreflight(["one"], [{ ...saved, song }], config);
  expect(result.warnings).toEqual([]);
  expect(result.advice.join(" ")).toContain("outside the playable range");
  const disabled = {
    ...song,
    settings: { ...song.settings, ":options": JSON.stringify({ ...JSON.parse(song.settings[":options"]), preparation: { openingPresets: false } }) },
  };
  expect(playlistPreflight(["one"], [{ ...saved, song: disabled }], config)[0].warnings.join(" ")).toContain("commands that will not play");
});

it("passes the preset names on, so a recalled preset that changed is a warning for its song", () => {
  const chart = "[00:01] {label:GP-180: 069 Crunch Lead} {midi:cc 1 0 0} {midi:pc 1 68}";
  const song = { ...saved.song!, settings: { ...saved.song!.settings, "": chart } };
  const names = Array.from({ length: 200 }, (_, i) => (i === 68 ? "Clean Verb" : ""));
  const warnings = (presetNames?: { names: string[]; source: "live" }) =>
    playlistPreflight(["one"], [{ ...saved, song }], { ...config, presetNames })[0].warnings;
  expect(warnings({ names, source: "live" }).some((w) => w.includes('saved as "Crunch Lead"'))).toBe(true);
  expect(warnings().some((w) => w.includes("saved as"))).toBe(false);
});

it("reports the pedal's settings once for the whole playlist, on the first entry", () => {
  const rig = {
    device: "gp180" as const,
    globals: { midiInSource: 3, midiInChannelUsb: 0, clockSource: 0, clockOutTrs: 1, fsJack: 0 },
    transport: "system" as const,
    pedalChannel: 16,
    otherChannels: [1],
    appClock: false,
    tempoOnStart: false,
    downstreamPedals: true,
  };
  const result = playlistPreflight(["one", "one", "one"], [saved], { ...config, rig });
  const mentions = result.map((r) => [...r.errors, ...r.warnings, ...r.advice].filter((text) => text.startsWith("Pedal settings:")).length);
  expect(mentions).toEqual([1, 0, 0]);
  expect(result[0].errors.find((text) => text.startsWith("Pedal settings:"))).toContain("MIDI in channel (USB)");
});

it("reports no pedal settings when no GP is connected", () => {
  const [result] = playlistPreflight(["one"], [saved], { ...config, rig: null });
  expect([...result.errors, ...result.warnings, ...result.advice].some((text) => text.startsWith("Pedal settings:"))).toBe(false);
});

it("counts the songs that choose RC-10R drums when the cues are off, once, on the first entry", () => {
  const pedal = (id: string): LibraryPreflightSong => ({
    ...saved,
    id,
    song: { ...saved.song!, id, settings: { ...saved.song!.settings, ":options": JSON.stringify({ ...JSON.parse(saved.song!.settings[":options"]), partChoice: { drums: "pedal" } }) } },
  });
  const songs = [pedal("a"), pedal("b"), saved];
  const [first, second] = playlistPreflight(["a", "b", "one"], songs, { ...config, cuesArmed: false });
  expect(first.warnings).toContain("2 songs use RC-10R drums but cues are off; they will play their fallback drums.");
  expect(second.warnings.join(" ")).not.toContain("RC-10R drums");
  expect(playlistPreflight(["a", "b"], songs, { ...config, cuesArmed: true })[0].warnings.join(" ")).not.toContain("RC-10R drums");
  expect(playlistPreflight(["a", "b"], songs, config)[0].warnings.join(" ")).not.toContain("RC-10R drums");
});


it("includes live band renders in the active and preloaded song memory estimate", () => {
  const duration = 360;
  const audio = ["source", "vocals", "guitar", "drums", "bass", "piano", "other"].map((name) => ({ name, sampleRate: 44100, frames: duration * 44100, channels: 2 }));
  const song = { ...saved.song!, duration, audio, settings: { ...saved.song!.settings, ":options": JSON.stringify({ band: { liveVariants: true } }) } };
  const result = playlistPreflight(["one", "one"], [{ ...saved, song }], config);
  expect(result[0].notes.join(" ")).toContain("Live band changes add about 508 MB");
  expect(result[0].warnings.join(" ")).toContain("1.5 GiB audio memory budget");
  expect(result[1].warnings.join(" ")).not.toContain("1.5 GiB audio memory budget");
});


it("flags a Rig table that uses an unassigned effect control", () => {
  const song = {
    ...saved.song!,
    settings: { ...saved.song!.settings, ":options": JSON.stringify({ rig: {
      rows: [{ id: "load", cells: { "boss-ir200": { extras: [{ action: "solo" }] } } }],
    } }) },
  };
  const [checked] = playlistPreflight(["one"], [{ ...saved, song }], {
    ...config,
    rigLibrary: { profiles: [], owned: ["boss-ir200"], channels: {}, assignments: {}, presets: {} },
  });
  expect(checked.warnings).toContain("Rig pedal BOSS IR-200 needs SOLO SW CC assigned.");
});

it("checks the memory estimate for consecutive songs with no live band variants", () => {
  const duration = 360;
  const audio = ["source", "vocals", "guitar", "drums", "bass", "piano", "other"].map((name) => ({
    name, sampleRate: 48000, frames: duration * 48000, channels: 2,
  }));
  const song = { ...saved.song!, duration, audio };
  const [first, last] = playlistPreflight(["one", "one"], [{ ...saved, song }], config);
  expect(first.warnings.join(" ")).toContain("next preload: about 1.80 GiB estimated decoded audio");
  expect(last.notes.join(" ")).toContain("0.90 GiB estimated decoded audio");
});

describe("RC-10R settings (spec 191)", () => {
  const system = {
    controlChannel: 2,
    noteChannel: null,
    transmitChannel: null,
    programChangeOut: true,
    clockOut: true,
    syncClock: 2,
    cc: { rhythmStart: 80, rhythmDivision: 81, rhythmFill: 82, rhythmStop: 83, rhythmBreak: null, rhythmLevel: null, loopStart: 70, loopStop: 71, loopUndoRedo: 72 },
    counter: 1,
  };
  const reading = (patch: Partial<typeof system> = {}, readAt = "2026-11-27T10:00:00Z") => ({
    readAt,
    reading: { system: { ...system, ...patch }, storageBytes: 0, loopBytes: 0, backupCopyBytes: 0 },
  });
  const now = Date.parse("2026-12-01T12:00:00Z");
  /** A song with automatic RC-10R cues; `marks` put band stops in it, which the cues play as rhythm breaks. */
  function rhythmSong(id: string, drums: "pedal" | "generated", marks: { kind: string; time: number }[] = []): LibraryPreflightSong {
    const input = {
      key: id,
      title: id,
      duration: 10,
      settings: {
        ":bpm": "120",
        ":options": JSON.stringify({
          tempoSource: "manual",
          analysis: { audioId: "x", version: 1 },
          rhythmExport: { version: 1, bpm: 120, meter: "4/4", parts: {} },
          sections: [{ id: "v", name: "Verse", start: 0, end: 10, mode: "continue" }],
          band: { marks },
          partChoice: { drums },
        }),
        "": "",
      },
    };
    const draft = suggestRhythmAutomation(input, 1);
    const options = { ...JSON.parse(input.settings[":options"]), rhythmAutomation: automaticRhythmSettings(input, draft, { channel: 2, start: 80, division: 81, fill: 82, stop: 83 }) };
    return { ...saved, id, song: { ...saved.song!, id, title: id, settings: { ...input.settings, ":options": JSON.stringify(options) } } };
  }
  const allText = (check: { warnings: string[]; advice: string[]; notes: string[] }) => [...check.warnings, ...check.advice, ...check.notes].join(" ");

  it("warns about a break that is OFF on the pedal only on the songs whose cues send breaks", () => {
    const songs = [rhythmSong("breaks", "pedal", [{ kind: "stop", time: 6 }]), rhythmSong("plain", "pedal")];
    const [withBreaks, plain] = playlistPreflight(["breaks", "plain"], songs, { ...config, rc10rReading: reading(), now });
    expect(withBreaks.warnings).toContain("RC-10R: Rhythm break is OFF on the pedal; this song sends CC#84.");
    expect(allText(plain)).not.toContain("RC-10R:");
  });

  it("warns about a wrong control channel on every pedal-drum song and leaves generated drums alone", () => {
    const songs = [rhythmSong("a", "pedal"), rhythmSong("b", "pedal"), rhythmSong("c", "generated")];
    const checks = playlistPreflight(["a", "b", "c"], songs, { ...config, rc10rReading: reading({ controlChannel: 3 }), now });
    const text = "RC-10R: Control channel (RX CTRL CH) is channel 3 on the pedal; this song sends channel 2.";
    expect(checks[0].warnings).toContain(text);
    expect(checks[1].warnings).toContain(text);
    expect(allText(checks[2])).not.toContain("RC-10R:");
  });

  it("asks for a reading once when there is none, notes an old one once, and says nothing without pedal-drum songs", () => {
    const songs = [rhythmSong("a", "pedal"), rhythmSong("b", "pedal")];
    const [first, second] = playlistPreflight(["a", "b"], songs, { ...config, rc10rReading: null, now });
    expect(first.advice.filter((text) => text.startsWith("Read the RC-10R"))).toHaveLength(1);
    expect(allText(second)).not.toContain("Read the RC-10R");
    const old = playlistPreflight(["a", "b"], songs, { ...config, rc10rReading: reading({}, "2026-11-20T10:00:00Z"), now });
    expect(old[0].notes.filter((text) => text.startsWith("The RC-10R settings were last read"))).toHaveLength(1);
    expect(allText(old[1])).not.toContain("last read");
    const recent = playlistPreflight(["a"], songs, { ...config, rc10rReading: reading(), now });
    expect(allText(recent[0])).not.toContain("last read");
    expect(allText(playlistPreflight(["one"], [saved], { ...config, rc10rReading: null, now })[0])).not.toContain("RC-10R");
  });
});

it("gives each entry the facts its joins need, with the entry's own end and Play choices", () => {
  const song = {
    ...saved.song!,
    settings: {
      ":bpm": "100",
      ":options": JSON.stringify({ speed: 1.2, tempoSource: "manual", analysis: {}, countInBars: 1, trimEnd: 8, endBehaviour: "stop" }),
      "": "[00:00] {midi:pc 1 4}\n[00:05] {midi:pc 1 6}\n[00:09] {midi:pc 1 8}",
    },
  };
  const disabled = { enabled: false, settleMs: 100, openingPresets: true };
  const [plain, overridden] = playlistPreflight(["one", "one"], [{ ...saved, song }], {
    ...config,
    tempoOnStart: false,
    preparationDefaults: disabled,
    overrides: [null, { autoplay: false, endBehaviour: "next" }],
  });
  expect(plain.joinSide).toMatchObject({
    entry: 1,
    title: "Opening",
    bpm: 120,
    beatsPerBar: 4,
    countInBars: 1,
    endBehaviour: "stop",
    waitsForPlay: false,
    preparation: null,
    opening: [{ channel: 1, program: 4 }],
    // The cue at 9 s is past the 8 s trim, so the song ends on PC 6
    closing: [{ channel: 1, program: 6 }],
  });
  expect(plain.joinSide!.seconds).toBeCloseTo(8 / 1.2);
  expect(overridden.joinSide).toMatchObject({ entry: 2, endBehaviour: "next", waitsForPlay: true });
  // A song with errors gives no join facts
  const broken = { ...song, settings: { ...song.settings, "": "[00:00] {midi:pc 1}" } };
  expect(playlistPreflight(["one"], [{ ...saved, song: broken }], config)[0].joinSide).toBeUndefined();
});

it("counts the Before song commands a join has to wait for", () => {
  const song = { ...saved.song!, settings: { ...saved.song!.settings, "": "[00:00] {midi:pc 1 4}\n{midi@prepare:pc 2 5}" } };
  const [result] = playlistPreflight(["one"], [{ ...saved, song }], { ...config, tempoOnStart: false, preparationDefaults: { enabled: true, settleMs: 300, openingPresets: true } });
  expect(result.joinSide!.preparation).toEqual({ groups: 2, waitMs: result.preparation!.totalWaitMs });
  expect(result.joinSide!.opening).toEqual([{ channel: 1, program: 4 }, { channel: 2, program: 5 }]);
});

it("adds a saved speed render to the memory estimate and keeps the parts for the heaviest join (spec 220)", () => {
  const duration = 300;
  const audio = ["source", "vocals", "guitar", "drums", "bass", "piano", "other"].map((name) => ({
    name, sampleRate: 48000, frames: duration * 48000, channels: 2,
  }));
  const plain = { ...saved, id: "plain", song: { ...saved.song!, id: "plain", duration, audio } };
  const options = JSON.stringify({ ...JSON.parse(saved.song!.settings[":options"] || "{}"), speed: 0.8 });
  const slow = { ...saved, id: "slow", song: { ...plain.song, id: "slow", settings: { ...saved.song!.settings, ":options": options } } };
  const [first, second] = playlistPreflight(["plain", "slow"], [plain, slow], config);
  const tracks = 6 * 2 * duration * 48000 * 4;
  expect(second.memory?.parts.render).toBe(Math.round(tracks / 0.8));
  expect(first.memory).toMatchObject({ entry: 1, next: 2, parts: { audio: 2 * 7 * 2 * duration * 48000 * 4, render: Math.round(tracks / 0.8) } });
  expect(first.warnings.join(" ")).toMatch(/of speed or pitch renders\), over the 1\.5 GiB audio memory budget\./);
  expect(second.memory?.next).toBeNull();
});

describe("bench results in the show check (spec 222)", () => {
  const input = {
    key: "one",
    title: "Opening",
    duration: 10,
    settings: {
      ":bpm": "140",
      ":options": JSON.stringify({ rhythmExport: { version: 1, bpm: 140, meter: "4/4", parts: {} }, sections: [{ id: "v", name: "Verse", start: 0, end: 10, mode: "continue" }] }),
      "": "",
    },
  };
  const options = {
    ...JSON.parse(input.settings[":options"]),
    rhythmAutomation: automaticRhythmSettings(input, suggestRhythmAutomation(input, 6), { channel: 2, start: 80, division: 81, fill: 82, stop: 83 }),
  };
  const song = { ...saved.song!, settings: { ...input.settings, ":options": JSON.stringify(options) } };
  const rc10rCues = () => {
    const cued = songCues(song.settings[""], [], null, { duration: 10, settings: song.settings });
    const { sheet } = buildCueSheet({
      song: "Opening", bpm: 140, beatsPerBar: 4, firstBeatSec: 0, clock: false, clockFollowsBeats: false, cues: cued.cues,
      sections: parseSections(options.sections), pedals: [],
    });
    return sheet.messages.filter((message) => message.device === "RC-10R" && !(message.bytes[0] === 0xc1));
  };
  const bench = (results: BenchResult["events"][number]["result"][], bpm = 140): BenchResult => ({
    song: "Opening", name: "Replay", recordedAt: "2026-12-16T10:00:00.000Z", transport: "USB MIDI", sync: "USB", firmware: "", output: "RC-10R",
    controlChannel: 2, test: { filter: { device: "RC-10R" }, offsetBars: 0, speed: 1, clock: false, sendStart: false, allowPhraseRecall: false },
    tempo: { bpm, beatsPerBar: 4, firstBeatSec: 0 }, covered: { fromSec: 0, toSec: 10 },
    events: rc10rCues().map((message, index) => ({ atSec: message.atSec, bytes: message.bytes, result: results[index] ?? "pass", detail: null })),
    cueDigest: "c", settingsDigest: "s",
  });
  const check = (results: BenchResult[]) => playlistPreflight(["one"], [{ ...saved, song }], { ...config, benchResults: () => results })[0];

  it("notes a passed RC-10R test, warns about a failed or outdated one and adds nothing without one", () => {
    expect(rc10rCues().length).toBeGreaterThan(0);
    const passed = check([bench([])]);
    expect(passed.notes.join(" ")).toMatch(/RC-10R: Bench test on 16 Dec 2026, USB MIDI: (all \d+ cues|the cue) passed\./);
    expect(passed.warnings.join(" ")).not.toContain("Bench test");
    const failed = check([bench(["fail"])]);
    expect(failed.warnings.join(" ")).toMatch(/RC-10R: Bench test on 16 Dec 2026, USB MIDI: \d+ of \d+ cues? passed, 1 failed\./);
    expect(failed.errors).toEqual([]);
    expect(check([bench([], 120)]).warnings.join(" ")).toContain("RC-10R: Bench test no longer matches this song's cues (tested 16 Dec 2026, USB MIDI)");
    const none = check([]);
    expect([...none.notes, ...none.warnings].join(" ")).not.toContain("Bench test");
  });

  it("counts the bar as the song does, from its beat grid, so a test of a song in 3 still matches", () => {
    const beatGrid = { bpm: 140, beatsPerBar: 3, downbeat: 0, beats: Array.from({ length: 23 }, (_, i) => (i * 60) / 140) };
    const inThree = { ...song, settings: { ...song.settings, ":options": JSON.stringify({ ...options, beatGrid }) } };
    const tested = { ...bench([]), tempo: { bpm: 140, beatsPerBar: 3, firstBeatSec: 0 } };
    const [report] = playlistPreflight(["one"], [{ ...saved, song: inThree }], { ...config, benchResults: () => [tested] });
    expect(report.warnings.join(" ")).not.toContain("no longer matches");
    expect(report.notes.join(" ")).toContain("RC-10R: Bench test on 16 Dec 2026, USB MIDI");
  });
});

it("says which songs need a named output this computer lacks or has switched off", () => {
  const song = { ...saved.song!, settings: { ":bpm": "120", "": "[00:01] {midi:>lights pc 1 2}" } };
  const check = (destinations: NonNullable<Parameters<typeof playlistPreflight>[2]["destinations"]>) =>
    playlistPreflight(["one"], [{ ...saved, song }], { ...config, destinations })[0].warnings.join(" ");
  const lights = { role: "lights", label: "Lights", port: { id: "p", name: "UM-ONE", transport: "system" as const }, clock: false, send: true };
  expect(check([])).toContain("1 cue goes to >lights, and no MIDI output has that name here");
  expect(check([{ ...lights, send: false }])).toContain("sending to Lights is off");
  expect(check([lights])).not.toContain("lights");
});
