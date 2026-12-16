import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { makeEmergencyTracks, type EmergencyProgress } from "@/song/performance/emergency-export";
import type { LibrarySong, Playlist } from "@shared/song-library";

type State =
  | { kind: "idle" }
  | { kind: "making"; progress: EmergencyProgress | null }
  | { kind: "done"; where: string }
  | { kind: "stopped" }
  | { kind: "failed"; message: string };

/**
 * "Make emergency tracks" (spec 231): one stereo WAV for each song of the set and a cue card, for a spare player if the computer fails.
 * The export can be stopped between songs; a stopped or failed export leaves no finished folder behind.
 */
export function EmergencyTracks({ playlist, songs }: { playlist: Playlist; songs: readonly LibrarySong[] }) {
  const [state, setState] = useState<State>({ kind: "idle" });
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);

  const start = async () => {
    const abort = new AbortController();
    controller.current = abort;
    setState({ kind: "making", progress: null });
    try {
      const where = await makeEmergencyTracks(playlist, songs, {
        signal: abort.signal,
        onProgress: (progress) => setState({ kind: "making", progress }),
      });
      if (abort.signal.aborted) setState({ kind: "stopped" });
      else setState(where ? { kind: "done", where } : { kind: "idle" });
    } catch (e) {
      setState({ kind: "failed", message: e instanceof Error ? e.message : String(e) });
    } finally {
      if (controller.current === abort) controller.current = null;
    }
  };

  const making = state.kind === "making";
  const progress = making ? state.progress : null;
  return (
    <div className="space-y-1">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" disabled={making} onClick={() => void start()}>
          Make emergency tracks
        </Button>
        {making && (
          <Button variant="outline" onClick={() => controller.current?.abort()}>
            Stop
          </Button>
        )}
      </div>
      <p className="text-[11px] text-pretty text-silkscreen-3">
        One stereo file for each song, with no click, count-in or guide, and a cue card, for a spare player if the computer fails. Nothing
        is sent to your pedals.
      </p>
      {progress && (
        <p role="status">
          {progress.title ? `Making ${progress.done + 1} of ${progress.total}: ${progress.title}` : "Writing the cue card"}
        </p>
      )}
      {making && !progress && <p role="status">Choose where to put the folder.</p>}
      {state.kind === "done" && <p role="status">The emergency tracks and their cue card are in {state.where}.</p>}
      {state.kind === "stopped" && <p role="status">Stopped. No folder was finished.</p>}
      {state.kind === "failed" && <p role="alert">The emergency tracks were not made: {state.message} No folder was finished.</p>}
    </div>
  );
}
