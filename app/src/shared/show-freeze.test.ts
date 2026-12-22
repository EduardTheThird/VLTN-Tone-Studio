import { describe, expect, it } from "vitest";
import type { LibrarySong } from "./song-library";
import { validatePlaylists } from "./song-library";
import { changeLines, fingerprint, freezeShow, hasChanges, isFrozenShow, remapFrozen, showChanges } from "./show-freeze";

const A = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const B = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
const C = "cccccccc-cccc-cccc-cccc-cccccccccccc";
const P = "11111111-1111-1111-1111-111111111111";
const validId = (id: string) => /^[a-f0-9-]{36}$/.test(id);

const song = (id: string, title: string, extra: Partial<LibrarySong> = {}): LibrarySong => ({
  id,
  title,
  artist: "",
  sourceName: `${title}.wav`,
  duration: 200,
  audio: [{ name: "mix", sampleRate: 44100, frames: 8820000, channels: 2, file: "mix.flac", sha256: "ab".repeat(32), kind: "source" }],
  settings: { "": "[00:00] [Am] [F]", ":bpm": "120", ":options": "{}" },
  updated: "2026-12-16T10:00:00.000Z",
  ...extra,
});
const songs = [song(A, "Insomnia"), song(B, "Silence"), song(C, "Burn")];
const AT = "2026-12-16T16:02:00.000Z";

describe("frozen shows (spec 219)", () => {
  it("finds nothing changed in the show it froze", () => {
    const frozen = freezeShow([A, B, C], songs, undefined, AT);
    expect(frozen.entries.map((e) => e.title)).toEqual(["Insomnia", "Silence", "Burn"]);
    const changes = showChanges(frozen, [A, B, C], songs, undefined);
    expect(hasChanges(changes)).toBe(false);
    expect(changeLines(changes)).toEqual([]);
  });

  it("names each part of a re-saved song that changed", () => {
    const frozen = freezeShow([A, B], songs, undefined, AT);
    const edited = [
      song(A, "Insomnia", { settings: { "": "[00:00] [Am] [G]", ":bpm": "126", ":options": "{}" } }),
      song(B, "Silence", { audio: [{ ...songs[1].audio[0], gain: 0.8 }] }),
      songs[2],
    ];
    const changes = showChanges(frozen, [A, B], edited, undefined);
    expect(changes.changed).toEqual([
      { title: "Insomnia", parts: ["chart", "tempo"] },
      { title: "Silence", parts: ["mix"] },
    ]);
    expect(changeLines(changes)).toEqual(["Insomnia: chart and tempo changed.", "Silence: track mix changed."]);
  });

  it("leaves the player's own notes out of the song settings", () => {
    const withOptions = (options: string) => [song(A, "Insomnia", { settings: { ...songs[0].settings, ":options": options } })];
    const frozen = freezeShow([A], withOptions('{"countIn":4}'), undefined, AT);
    const noted = withOptions('{"countIn":4,"rehearsalRanges":[{"name":"Solo"}],"lyricTimings":{"3":"checked"}}');
    expect(hasChanges(showChanges(frozen, [A], noted, undefined))).toBe(false);
    expect(showChanges(frozen, [A], withOptions('{"countIn":2}'), undefined).changed).toEqual([{ title: "Insomnia", parts: ["setup"] }]);
    expect(hasChanges(showChanges(freezeShow([A], songs, undefined, AT), [A], withOptions('{"rehearsalRanges":[]}'), undefined))).toBe(false);
  });

  it("notices new audio, an entry's own settings and a PDF chart", () => {
    const frozen = freezeShow([A], songs, [null], AT);
    const edited = [song(A, "Insomnia", { audio: [{ ...songs[0].audio[0], sha256: "cd".repeat(32) }], chart: { bytes: 10, sha256: "ef".repeat(32) } })];
    const changes = showChanges(frozen, [A], edited, [{ autoplay: false }]);
    expect(changes.changed).toEqual([{ title: "Insomnia", parts: ["audio", "chart", "entry"] }]);
  });

  it("reports the order, songs added and removed, and songs that left the library", () => {
    const frozen = freezeShow([A, B, C], songs, undefined, AT);
    expect(changeLines(showChanges(frozen, [B, A, C], songs, undefined))).toEqual(["The running order changed."]);
    const withoutBurn = songs.slice(0, 2);
    const changes = showChanges(frozen, [A, B, A], withoutBurn, undefined);
    expect(changes.orderChanged).toBe(false);
    expect(changeLines(changes)).toEqual(["Burn is no longer in the library.", "Insomnia was added at 3."]);
    expect(changeLines(showChanges(frozen, [A, C], songs, undefined))).toEqual(["Silence is no longer in the show."]);
  });

  it("matches a repeated song occurrence by occurrence, with its own entry settings", () => {
    const frozen = freezeShow([A, B, A], songs, [null, null, { stageNote: "Encore" }], AT);
    expect(hasChanges(showChanges(frozen, [A, B, A], songs, [null, null, { stageNote: "Encore" }]))).toBe(false);
    expect(showChanges(frozen, [A, B, A], songs, [null, null, null]).changed).toEqual([{ title: "Insomnia", parts: ["entry"] }]);
  });

  it("gives a stable short fingerprint", () => {
    expect(fingerprint("abc")).toBe(fingerprint("abc"));
    expect(fingerprint("abc")).not.toBe(fingerprint("abd"));
    expect(fingerprint("")).toMatch(/^[0-9a-f]{14}$/);
  });

  it("is kept by playlist checks, also for songs that have left the library, and follows a restore's new ids", () => {
    const frozen = freezeShow([A, B], songs, undefined, AT);
    expect(isFrozenShow(frozen, validId)).toBe(true);
    expect(() => validatePlaylists([{ id: P, name: "Gig", songs: [A], frozen }], songs.slice(0, 1))).not.toThrow();
    expect(() => validatePlaylists([{ id: P, name: "Gig", songs: [A], frozen: { at: "soon", entries: [] } }], songs)).toThrow("Invalid frozen show.");
    expect(isFrozenShow({ at: AT, entries: [{ songId: A, title: "x", parts: { audio: "not hex" } }] }, validId)).toBe(false);
    // A part another version added is kept, so a copy frozen elsewhere never stops the library from opening.
    expect(isFrozenShow({ at: AT, entries: [{ ...frozen.entries[0], parts: { ...frozen.entries[0].parts, pedals: "0".repeat(14) } }] }, validId)).toBe(true);
    const moved = remapFrozen(frozen, new Map([[A, C]]));
    expect(moved.entries.map((e) => e.songId)).toEqual([C, B]);
  });
});
