import { blockSummaries } from "@shared/playlist-sets";
import type { LibrarySong, Playlist } from "@shared/song-library";
import { csv } from "@/lib/download-text";
import { runningSeconds } from "./running-time";
import { playerShapeFromOptions } from "./song-shape";
import { speedFromOptions } from "./speed";
import type { EntryOverride } from "@shared/entry-overrides";

export function setTime(seconds: number): string {
  const rounded = Math.max(0, Math.round(seconds));
  const mins = Math.floor(rounded / 60);
  const secs = String(rounded % 60).padStart(2, "0");
  if (mins < 60) return `${mins}:${secs}`;
  return `${Math.floor(mins / 60)}:${String(mins % 60).padStart(2, "0")}:${secs}`;
}

const line = (text: string) => text.replace(/\s+/g, " ").trim();

/** The entry's plan for finishing on the instrument alone, as one line, or "" when it has none (spec 232). */
export function unpluggedLine(override: EntryOverride | null | undefined): string {
  const plan = override?.unplugged;
  if (!plan) return "";
  return [
    plan.chord && `Hold ${line(plan.chord)}`,
    plan.phrase && `Repeat ${line(plan.phrase)}`,
    plan.patch && `Patch ${line(plan.patch)}`,
    plan.count && `Count ${line(plan.count)}`,
    plan.ending && `End ${line(plan.ending)}`,
  ]
    .filter(Boolean)
    .join(" · ");
}

/** What the performer must know to play the song's chords by hand: the key, a capo, and a pitch shift the track plays at. */
export function playingNotes(song: LibrarySong | undefined): string {
  if (!song) return "";
  const speed = speedFromOptions(song.settings[":options"] ?? "");
  const shift = speed.semitones;
  return [
    song.key ? line(song.key) : "",
    speed.capo ? `capo ${speed.capo}` : "",
    shift ? `track pitch ${shift > 0 ? "+" : ""}${shift}` : "",
  ]
    .filter(Boolean)
    .join(" · ");
}

/**
 * The emergency strip (spec 232): one line for each entry with its plan for finishing on the instrument if the playback stops. It is
 * plain text, so it can be printed or copied to a spare device and read with the computer off. It never suggests starting other audio.
 */
export function emergencyStrip(playlist: Playlist, songs: readonly LibrarySong[]): string {
  const byId = new Map(songs.map((song) => [song.id, song]));
  const text = [`${line(playlist.name)} · if the playback stops`, "Finish on your instrument with the plan for the song. This sheet needs no computer.", ""];
  playlist.songs.forEach((id, index) => {
    const song = byId.get(id);
    const notes = playingNotes(song);
    const plan = unpluggedLine(playlist.overrides?.[index]);
    text.push(`${index + 1}. ${line(song?.title ?? "Missing song")}${notes ? ` [${notes}]` : ""}  ${plan || "No plan saved."}`);
  });
  return text.join("\n") + "\n";
}

function plannedClock(start: string | undefined, elapsed: number): string {
  if (!start) return "";
  const [hours, mins] = start.split(":").map(Number);
  const seconds = hours * 3600 + mins * 60 + Math.round(elapsed);
  const days = Math.floor(seconds / 86400);
  const clock = new Date((seconds % 86400) * 1000).toISOString().slice(11, 19);
  return days ? `${clock} (+${days}d)` : clock;
}

export function setSheet(playlist: Playlist, songs: readonly LibrarySong[]) {
  const byId = new Map(songs.map((song) => [song.id, song]));
  const blocks = blockSummaries(playlist, songs, runningSeconds);
  const total = blocks.reduce((sum, block) => sum + block.seconds, 0);
  const text = [line(playlist.name), `${playlist.songs.length} entries · ${setTime(total)} estimated music time`,
    "Times count one pass through each trimmed song at its saved speed. Breaks, holds, repeats and crossfades are excluded."];
  if (playlist.times?.crewCall) text.push(`Crew call · ${playlist.times.crewCall}`);
  if (playlist.times?.firstSong) text.push(`Show start · ${playlist.times.firstSong}`, "Planned start times include the entered breaks.");
  const rows: (string | number)[][] = [["Position", "Set", "Title", "Artist", "Duration", "Elapsed music", "Entry instructions", "Estimated local start", "Stage note", "Crew call", "Break before set (min)", "If the playback stops"]];
  let elapsed = 0;
  let breaks = 0;
  let completeTiming = true;
  for (const block of blocks) {
    const heading = line(block.name || (blocks.length > 1 ? "Before first set" : ""));
    const breakMinutes = block.set?.breakMinutes ?? 0;
    breaks += breakMinutes * 60;
    if (heading) text.push("", `${heading} · ${setTime(block.seconds)}`);
    if (breakMinutes) text.push(`Estimated break before this set · ${breakMinutes} min`);
    for (let index = block.start; index < block.end; index++) {
      const song = byId.get(playlist.songs[index]);
      const title = line(song?.title ?? "Missing song");
      const artist = line(song?.artist ?? "");
      const duration = song ? runningSeconds(song) : null;
      const override = playlist.overrides?.[index];
      const end = override?.endBehaviour ?? (song && playerShapeFromOptions(song.settings[":options"] ?? "").endBehaviour);
      const notes = [
        override?.autoplay === false ? "Wait for Play" : "",
        end && (end !== "next" || override?.endBehaviour) ? `${{ next: "Advance", stop: "Stop", loop: "Loop" }[end]} at end` : "",
      ].filter(Boolean).join(", ");
      const start = completeTiming ? plannedClock(playlist.times?.firstSong, elapsed + breaks) : "";
      const stageNote = override?.stageNote ?? "";
      rows.push([index + 1, heading, title, artist, duration === null ? "" : setTime(duration), setTime(elapsed), notes,
        start, stageNote, playlist.times?.crewCall ?? "", index === block.start && breakMinutes ? breakMinutes : "", unpluggedLine(override)]);
      text.push(`${start ? start + "  " : ""}${index + 1}. ${title}${artist ? " — " + artist : ""}  [${duration === null ? "?" : setTime(duration)}]${notes ? " · " + notes : ""}`);
      if (stageNote) text.push(...stageNote.split(/\r?\n/).map((part) => "   " + part));
      const unplugged = unpluggedLine(override);
      if (unplugged) text.push(`   If the playback stops: ${unplugged}`);
      if (duration === null) completeTiming = false;
      elapsed += duration ?? 0;
    }
  }
  return { text: text.join("\n") + "\n", csv: csv(rows) };
}
