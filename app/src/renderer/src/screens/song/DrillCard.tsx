import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useSongLibrary } from "@/song/library";
import { DRILL_FAULTS, DRILL_LABELS, useDrill } from "@/song/performance/drill";
import type { PerformanceSession } from "@/song/performance/session";

/**
 * "Rehearse a failure" (spec 204). Each button runs a fault through the app's real handling, so the response can be practised before a
 * gig. The full drill with cables, sleep and the projector is in docs/SHOW-DAY-DRILL.md.
 */
export function DrillCard({ session }: { session: Pick<PerformanceSession, "stageFault"> }) {
  const on = useDrill((s) => s.on);
  const setPlaying = useSongLibrary((s) => s.playlistPlaying);
  const [message, setMessage] = useState("");
  const toggle = () => {
    try {
      useDrill.getState().setOn(!on, setPlaying);
      setMessage(on ? "" : "Drill on. Play a song, then stage a fault.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
    }
  };
  return (
    <section aria-label="Rehearse a failure" className="space-y-3 rounded border border-seam p-4 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="font-medium">Rehearse a failure</h3>
        <Button size="sm" variant="outline" aria-pressed={on} onClick={toggle}>{on ? "End drill" : "Start drill"}</Button>
      </div>
      <p className="text-silkscreen-3">
        Practise what you will see if something breaks on stage. Faults go through the same handling as the real thing. Stage mode shows
        DRILL while this is on, and it can't start while a set plays.
      </p>
      {on && (
        <ul className="divide-y divide-seam">
          {DRILL_FAULTS.map((fault) => (
            <li key={fault} className="grid grid-cols-[12rem_minmax(0,1fr)] items-center gap-3 py-2">
              <Button size="sm" variant="outline" onClick={() => {
                setMessage(session.stageFault(fault) ? `Staged: ${DRILL_LABELS[fault].label.toLowerCase()}.` : "Nothing to stage: arm a MIDI output first.");
              }}>{DRILL_LABELS[fault].label}</Button>
              <span className="text-silkscreen-3">{DRILL_LABELS[fault].expect}</span>
            </li>
          ))}
        </ul>
      )}
      {message && <p role="status">{message}</p>}
    </section>
  );
}
