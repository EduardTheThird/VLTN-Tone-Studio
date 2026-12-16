import { expect, it } from "vitest";
import { buildSongUsage, songsUsingSlot, songUsageText } from "./song-usage";

const song = (id: string, title: string, chart: string) => ({ id, title, settings: { "": chart } });
const songs = [
  song("a", "Insomnia", "[0:00] {midi:cc 16 0 0} {midi:pc 16 11} {label:GP-180: 012 Clean}\n[0:30] {midi:cc 16 0 0} {midi:pc 16 11} {label:GP-180: 012 Clean}"),
  // A name edited by hand: the bytes still say preset 40.
  song("b", "Silence", "[0:10] {midi:cc 16 0 0} {midi:pc 16 39} {label:GP-180: 040 Old name}"),
  // The same preset number on the GP-150, and another pedal's memory recall on its own channel.
  song("c", "Good Morning Girl", "[0:00] {midi:cc 1 0 0} {midi:pc 1 11} {label:GP-150: 012 Clean}\n[0:05] {midi:cc 3 0 0} {midi:pc 3 11} {label:RC-10R: Memory 12}"),
  // A channel-only recall with no label could be any pedal's.
  song("d", "Ghost", "[0:00] {midi:cc 16 0 0} {midi:pc 16 11}"),
  song("e", "Broken", "[0:00] {chase} {nochase} {midi:pc 1 1}"),
];

it("names the songs that recall each preset of the model, and the songs it could not check (spec 243)", () => {
  const usage = buildSongUsage(songs, "gp180");
  expect(usage.byPreset.get(11)).toEqual([{ id: "a", title: "Insomnia", cues: 2 }]);
  expect(usage.byPreset.get(39)).toEqual([{ id: "b", title: "Silence", cues: 1 }]);
  expect(usage.unchecked).toEqual(["Broken"]);
  expect(usage.numberOnly).toEqual(["Ghost"]);
  expect(buildSongUsage(songs, "gp150").byPreset.get(11)).toEqual([{ id: "c", title: "Good Morning Girl", cues: 1 }]);
  // Other models do not label their preset cues, so nothing is claimed for them.
  expect(buildSongUsage(songs, "gp5").byPreset.size).toBe(0);
});

it("lists each song once for a slot played by several presets, and says what was not checked", () => {
  const usage = buildSongUsage(songs, "gp180");
  const presets = [{ slot: 11, name: "Clean" }, { slot: 39, name: "Lead" }];
  expect(songsUsingSlot(presets, usage).map((s) => s.title)).toEqual(["Insomnia", "Silence"]);
  const label = (slot: number) => String(slot + 1).padStart(3, "0");
  expect(songUsageText(presets, usage, label)).toBe(
    "Recalled by Insomnia (012), Silence (040). Not checked: Broken, Ghost (a chart that can't be read, or a preset recalled by number only)",
  );
  const clean = buildSongUsage(songs.slice(0, 2), "gp180");
  expect(songUsageText([{ slot: 70, name: "Spare" }], clean, label)).toBe("No saved song recalls those presets");
  expect(songUsageText([], clean, label)).toBe("");
  expect(songUsageText(presets, null, label)).toBe("");
});
