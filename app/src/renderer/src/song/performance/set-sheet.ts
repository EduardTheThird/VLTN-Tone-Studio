import { blockSummaries } from "@shared/playlist-sets";
import type { LibrarySong, Playlist } from "@shared/song-library";
import { csv } from "@/lib/download-text";
import { runningSeconds } from "./running-time";
import { playerShapeFromOptions } from "./song-shape";

export function setTime(seconds: number): string {
  const rounded = Math.max(0, Math.round(seconds));
  const mins = Math.floor(rounded / 60);
  const secs = String(rounded % 60).padStart(2, "0");
  if (mins < 60) return `${mins}:${secs}`;
  return `${Math.floor(mins / 60)}:${String(mins % 60).padStart(2, "0")}:${secs}`;
}

const line = (text: string) => text.replace(/\s+/g, " ").trim();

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
  const rows: (string | number)[][] = [["Position", "Set", "Title", "Artist", "Duration", "Elapsed music", "Entry instructions", "Estimated local start", "Stage note", "Crew call", "Break before set (min)"]];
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
        start, stageNote, playlist.times?.crewCall ?? "", index === block.start && breakMinutes ? breakMinutes : ""]);
      text.push(`${start ? start + "  " : ""}${index + 1}. ${title}${artist ? " — " + artist : ""}  [${duration === null ? "?" : setTime(duration)}]${notes ? " · " + notes : ""}`);
      if (stageNote) text.push(...stageNote.split(/\r?\n/).map((part) => "   " + part));
      if (duration === null) completeTiming = false;
      elapsed += duration ?? 0;
    }
  }
  return { text: text.join("\n") + "\n", csv: csv(rows) };
}
