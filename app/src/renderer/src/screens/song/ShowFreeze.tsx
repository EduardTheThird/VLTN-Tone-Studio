import { useMemo } from "react";
import { Button } from "@/components/ui/button";
import { useSongLibrary } from "@/song/library";
import type { LibrarySong, Playlist } from "@shared/song-library";
import { changeLines, freezeShow, hasChanges, showChanges } from "@shared/show-freeze";

/** "Wed 16 Dec at 18:02" in the performer's own clock. */
function when(at: string): string {
  const date = new Date(at);
  const day = date.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
  const time = date.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
  return `${day} at ${time}`;
}

/**
 * Spec 219: freeze tonight's show. The frozen copy records the entries in order (a smart playlist's songs as its rules pick them now) and a
 * fingerprint of each song's saved audio, mix, chart, tempo, lyrics and settings. Any later difference is listed here, so a library edit
 * cannot quietly change a show that was checked and rehearsed.
 */
export function ShowFreeze({
  playlist,
  ids,
  songs,
  disabled,
}: {
  /** The saved playlist. */
  playlist: Playlist;
  /** The show's entries as they are now: the saved songs, or a smart playlist's songs. */
  ids: readonly string[];
  songs: readonly LibrarySong[];
  disabled: boolean;
}) {
  const updatePlaylist = useSongLibrary((s) => s.updatePlaylist);
  const { frozen } = playlist;
  const changes = useMemo(() => (frozen ? showChanges(frozen, ids, songs, playlist.overrides) : null), [frozen, ids, songs, playlist.overrides]);
  const freeze = () => void updatePlaylist(playlist.id, { frozen: freezeShow(ids, songs, playlist.overrides, new Date().toISOString()) });
  const unfreeze = () => void updatePlaylist(playlist.id, { frozen: undefined });
  if (!frozen || !changes)
    return (
      <section aria-label="Freeze for tonight" className="flex flex-wrap items-center gap-2 text-sm">
        <Button size="sm" variant="outline" disabled={disabled || !ids.length} onClick={freeze}>
          Freeze for tonight
        </Button>
        <span className="text-silkscreen-3">Records the show as it is now. Any later change to its songs, order or rules is listed here.</span>
      </section>
    );
  const changed = hasChanges(changes);
  const lines = changeLines(changes);
  return (
    <section aria-label="Frozen show" className={`space-y-2 rounded border p-3 text-sm ${changed ? "border-amber-400" : "border-seam"}`}>
      {changed ? (
        <div role="alert" className="space-y-1">
          <p className="font-medium">{`Changed since you froze it on ${when(frozen.at)}:`}</p>
          <ul className="list-disc pl-5">
            {lines.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
          <p className="text-silkscreen-3">Check playlist again, then freeze again if the changes are meant.</p>
        </div>
      ) : (
        <p role="status">{`Frozen on ${when(frozen.at)}. Nothing has changed since.`}</p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" disabled={disabled || !ids.length} onClick={freeze}>
          Freeze again
        </Button>
        <Button size="sm" variant="ghost" disabled={disabled} onClick={unfreeze}>
          Unfreeze
        </Button>
      </div>
    </section>
  );
}
