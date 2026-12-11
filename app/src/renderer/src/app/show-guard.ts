import { useEffect } from "react";
import { host } from "@/host";
import { useStageActivity } from "@/state/stage-activity";
import { useSetlists } from "@/screens/setlist/store";

/**
 * Tells the main process whether a show is running, so quitting or restarting for an update asks first (spec 119): a song or playlist
 * that plays, or a preset setlist on stage. A playing song wins, as its question is the one about stopping the music.
 */
export function useShowGuard(): void {
  useEffect(() => {
    const running = (): boolean | "setlist" => (useStageActivity.getState().busy ? true : useSetlists.getState().stage ? "setlist" : false);
    let last: boolean | "setlist" = running();
    const report = () => void host.app.setShowRunning(last).catch(() => {});
    // Always report on mount: after a page reload main may still hold "running" from before, and it must hear that nothing plays.
    report();
    const changed = () => {
      const now = running();
      if (now === last) return;
      last = now;
      report();
    };
    const stopSong = useStageActivity.subscribe(changed);
    const stopSetlist = useSetlists.subscribe(changed);
    return () => {
      stopSong();
      stopSetlist();
      last = false;
      report();
    };
  }, []);
}
