import { Button } from "@/components/ui/button";
import { downloadText } from "@/lib/download-text";
import { emergencyStrip, setSheet } from "@/song/performance/set-sheet";
import { EmergencyTracks } from "./EmergencyTracks";
import type { LibrarySong, Playlist } from "@shared/song-library";

export function SetSheet({ playlist, songs }: { playlist: Playlist; songs: readonly LibrarySong[] }) {
  if (!playlist.songs.length) return null;
  return (
    <details className="space-y-2 text-sm">
      <summary className="cursor-pointer">Download set sheet</summary>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" onClick={() => downloadText(playlist.name, "txt", setSheet(playlist, songs).text)}>Download text</Button>
        <Button variant="outline" onClick={() => downloadText(playlist.name, "csv", setSheet(playlist, songs).csv, "text/csv")}>Download CSV</Button>
        <Button variant="outline" onClick={() => downloadText(`${playlist.name} emergency strip`, "txt", emergencyStrip(playlist, songs))}>
          Download emergency strip
        </Button>
      </div>
      <EmergencyTracks playlist={playlist} songs={songs} />
    </details>
  );
}
