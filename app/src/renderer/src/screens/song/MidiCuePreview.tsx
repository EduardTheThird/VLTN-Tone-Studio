import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { csv, downloadText } from "@/lib/download-text";
import { matchingSections, type Cue } from "@/song/performance/chart";
import { buildCueSheet, coverageText, previewCueRows } from "@/song/performance/cue-sheet";
import { BenchResults } from "./BenchResults";
import { useSession, type PerformanceSession } from "@/song/performance/session";
import type { PlayRange } from "@/song/performance/transition";

const LIMIT = 200;

export interface CueSheetSong {
  title: string;
  beatsPerBar: number;
  firstBeatSec: number;
  pedals: readonly { name: string; channel: number }[];
  /** Every cue the song has. The session's leave the RC-10R out while its fallback drums play, and the bench needs them all the same. */
  cues: readonly Cue[];
}

/**
 * Lists every MIDI message the song sends, in song time, without sending any. The CSV is for reading; the cue sheet is the file
 * RC-10R Workbench replays on the bench, so a pedal cue that misbehaves can be reproduced without the audio and the whole rig.
 */
export function MidiCuePreview({ session, range, song, songKey }: {
  session: PerformanceSession;
  range?: PlayRange;
  song?: CueSheetSong;
  /** The song's settings key, to keep bench results with it (spec 222). Without it no results are shown. */
  songKey?: string;
}) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const cues = useSession(session, (s) => s.cues);
  const routed = useSession(session, (s) => s.routedCues);
  const sections = useSession(session, (s) => s.sections);
  const bpm = useSession(session, (s) => s.bpm);
  const clock = useSession(session, (s) => s.clock);
  const followsBeats = useSession(session, (s) => s.clockGrid !== null);
  const parseError = useSession(session, (s) => s.parseError);
  const start = range?.start ?? 0;
  const end = range?.end;
  const rows = useMemo(() => (open && !parseError ? previewCueRows([...cues, ...routed], sections, start, end) : []), [open, parseError, cues, routed, sections, start, end]);
  const unmatched = open && !parseError ? [...cues, ...routed].filter((cue) => cue.section && matchingSections(cue.section, sections).length === 0) : [];
  // Built while the preview is open, for the export and the bench results. Keyed on the song's fields: the caller passes a new object
  // each render.
  const title = song?.title;
  const beatsPerBar = song?.beatsPerBar;
  const firstBeatSec = song?.firstBeatSec;
  const pedals = song?.pedals;
  const songCues = song?.cues ?? cues;
  const sheet = useMemo(
    () => (open && title !== undefined && beatsPerBar !== undefined && firstBeatSec !== undefined && pedals && !parseError ? buildCueSheet({
      song: title, bpm, beatsPerBar, firstBeatSec, clock, clockFollowsBeats: followsBeats, cues: songCues, sections, pedals,
    }).sheet : null),
    [open, title, beatsPerBar, firstBeatSec, pedals, parseError, bpm, clock, followsBeats, songCues, sections],
  );
  const heldBack = open && !parseError && songCues.some((cue) => cue.managed === "rhythm") && !cues.some((cue) => cue.managed === "rhythm");
  const exportSheet = () => {
    if (!sheet) return;
    downloadText(`${sheet.song} cue sheet`, "json", JSON.stringify(sheet, null, 2), "application/json");
    const left = coverageText(sheet.coverage);
    setNote(`${sheet.messages.length} timed ${sheet.messages.length === 1 ? "message" : "messages"} saved, with a list of what the sheet leaves out for the bench.${left ? ` ${left}` : ""}`);
  };
  return (
    <details className="space-y-2 rounded border border-seam p-3 text-sm" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary className="cursor-pointer">Preview MIDI cues</summary>
      <p className="text-silkscreen-3">Every cue in song time, with section cues placed and macros expanded. No MIDI is sent.</p>
      {parseError && <p role="alert">{parseError}</p>}
      {!parseError && !rows.length && <p>No cues to send.</p>}
      {heldBack && (
        <p className="text-silkscreen-3">
          The song plays its own drums now, so its RC-10R cues are not sent and this list leaves them out. The bench cue sheet and results include them.
        </p>
      )}
      {!!unmatched.length && <p>Unmatched sections: {[...new Set(unmatched.map((cue) => cue.section!.name))].join(", ")}.</p>}
      {(!!rows.length || heldBack) && (
        <>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => downloadText(`${song?.title || "Song"} MIDI cues`, "csv", csv([
              ["Song time or trigger", "Cue", "Source", "Hex bytes", "Status"],
              ...rows.map((row) => [row.when, row.title, row.source, row.bytes, row.status]),
            ]), "text/csv")}>Download cue list (CSV)</Button>
            {song && <Button variant="outline" onClick={exportSheet}>Download cue sheet for the bench (JSON)</Button>}
          </div>
          {note && <p role="status" className="text-silkscreen-3">{note}</p>}
          {sheet && songKey && <BenchResults songKey={songKey} sheet={sheet} />}
          {rows.length > LIMIT && <p>Showing {LIMIT} of {rows.length} messages. The CSV has every message.</p>}
          <div className="max-h-64 overflow-auto">
            <table aria-label="MIDI cue preview" className="w-full text-left">
              <thead className="sticky top-0 bg-surface-solid"><tr><th>When</th><th>Cue</th><th>Hex bytes</th><th>Source</th></tr></thead>
              <tbody>{rows.slice(0, LIMIT).map((row, index) => (
                <tr key={index} className="border-t border-seam">
                  <td className="py-1 pr-2 whitespace-nowrap">{row.when}</td><td>{row.title}</td>
                  <td className="max-w-52 break-all font-mono">{row.bytes}</td><td>{row.source}{row.status && <span className="block text-led-warn">{row.status}</span>}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        </>
      )}
    </details>
  );
}
