import { useState } from "react";
import { Button } from "@/components/ui/button";
import { MAX_REHEARSAL_RANGES, rehearsalRanges, type RehearsalRange } from "@/song/performance/rehearsal-ranges";
import { getSetting, readOptions, setSetting } from "@/song/performance/settings";
import { useSession, type PerformanceSession } from "@/song/performance/session";
import { playerShapeFromOptions } from "@/song/performance/song-shape";
import { markTime, useMarkedMoments, type MarkedMoment } from "@/song/performance/marked-moments";

const field = "rounded border border-seam bg-transparent p-2";

export function RehearsalRanges({ session, songKey, stage }: { session: PerformanceSession; songKey: string; stage: boolean }) {
  const player = useSession(session, (s) => s.player);
  const running = useSession(session, (s) => s.playing || s.starting || s.playlistPlaying);
  const rehearsing = useSession(session, (s) => s.rehearsal);
  const [name, setName] = useState("");
  const [from, setFrom] = useState("");
  const [until, setUntil] = useState("");
  const [selected, setSelected] = useState("");
  const [status, setStatus] = useState("");
  const [, redraw] = useState(0);
  const length = player?.length ?? 0;
  const ranges = rehearsalRanges(readOptions<Record<string, unknown>>(songKey, {}).rehearsalRanges, length);
  const entry = ranges.find(({ id }) => id === selected);
  const marks = useMarkedMoments((m) => m.bySong[songKey]);
  const forget = useMarkedMoments((m) => m.forget);

  function save(next: RehearsalRange[]) {
    setSetting(songKey, ":options", JSON.stringify({ ...readOptions<Record<string, unknown>>(songKey, {}), rehearsalRanges: next }));
    redraw((n) => n + 1);
  }
  function fromMark(mark: MarkedMoment) {
    const around = session.barWindowAt(mark.at);
    if (!around) return setStatus("This song has no bars to count from. Enter the range by hand.");
    const base = `Mark at ${markTime(mark.at)}`;
    let label = base;
    for (let n = 2; ranges.some((range) => range.name.toLowerCase() === label.toLowerCase()); n++) label = `${base} (${n})`;
    const next = { id: crypto.randomUUID(), name: label, start: around.start, end: around.end };
    if (!rehearsalRanges([next], length).length) return setStatus("That mark is too near the end of the song for a range.");
    try {
      save([...ranges, next]);
      setSelected(next.id);
      setStatus(`Saved ${label}, ${next.start}–${next.end} s: two bars before the mark to two bars after. Check it, then enter it to loop.`);
    } catch (error) { setStatus(String(error)); }
  }
  function create() {
    if (!name.trim() || from === "" || until === "") return;
    if (ranges.some((range) => range.name.toLowerCase() === name.trim().toLowerCase())) return setStatus("A range already uses that name.");
    const next = { id: crypto.randomUUID(), name: name.trim(), start: Number(from), end: Number(until) };
    if (!rehearsalRanges([next], length).length) return setStatus("Set a range of at least half a second within the song.");
    try {
      save([...ranges, next]);
      setName(""); setFrom(""); setUntil(""); setSelected(next.id);
      setStatus(`Saved ${next.name}.`);
    } catch (error) { setStatus(String(error)); }
  }
  return length > 0 ? (
    <details className="space-y-2 rounded border border-seam p-3 text-sm">
      <summary className="cursor-pointer">Rehearsal ranges</summary>
      <p className="text-silkscreen-3">Save positions in source-song seconds. Enter a range while stopped, then press Play to loop it with your current count-in and mix.</p>
      <div className="flex flex-wrap items-end gap-2">
        <label className="grid gap-1">Range name<input className={field} maxLength={48} value={name} onChange={(event) => setName(event.target.value)} /></label>
        <label className="grid gap-1">Start seconds<input type="number" className={field + " w-28"} min="0" max={length} step="0.01" value={from} onChange={(event) => setFrom(event.target.value)} /></label>
        <label className="grid gap-1">End seconds<input type="number" className={field + " w-28"} min="0" max={length} step="0.01" value={until} onChange={(event) => setUntil(event.target.value)} /></label>
        <Button variant="outline" disabled={!name.trim() || !from || !until || ranges.length >= MAX_REHEARSAL_RANGES} onClick={create}>Save range</Button>
      </div>
      <div className="flex flex-wrap gap-2">
        <select className={field} aria-label="Saved rehearsal range" value={selected} disabled={rehearsing} onChange={(event) => setSelected(event.target.value)}>
          <option value="">Select range…</option>
          {ranges.map((range) => <option key={range.id} value={range.id}>{range.name} · {range.start}–{range.end} s</option>)}
        </select>
        <Button variant="outline" disabled={!entry || running || rehearsing || stage} onClick={() => {
          if (!entry) return;
          void session.enterRehearsal(entry).then((ok) => {
            if (ok) setStatus(`Rehearsing ${entry.name}. MIDI cues are disarmed.`);
          }).catch((error) => setStatus(String(error)));
        }}>Enter rehearsal range</Button>
        <Button variant="outline" disabled={!rehearsing} onClick={() => {
          void session.exitRehearsal(playerShapeFromOptions(getSetting(songKey, ":options"))).then(() => setStatus("Restored the song's live range."))
            .catch((error) => setStatus(String(error)));
        }}>Exit rehearsal</Button>
        <Button variant="ghost" disabled={!entry || rehearsing} onClick={() => {
          try { save(ranges.filter(({ id }) => id !== entry?.id)); setSelected(""); setStatus("Range removed."); }
          catch (error) { setStatus(String(error)); }
        }}>Remove range</Button>
      </div>
      {!!marks?.length && (
        <div className="space-y-1">
          <p className="text-silkscreen-3">Moments you marked in this song, newest first. A range from a mark runs two bars either side of it and never loops on its own.</p>
          <ul aria-label="Marked moments" className="space-y-1">
            {[...marks].reverse().map((mark) => (
              <li key={mark.id} className="flex flex-wrap items-center gap-2">
                <span>Marked at {markTime(mark.at)} on {new Date(mark.when).toLocaleString()}</span>
                <Button variant="outline" size="sm" disabled={ranges.length >= MAX_REHEARSAL_RANGES || rehearsing}
                  aria-label={`Save a range around ${markTime(mark.at)}`} onClick={() => fromMark(mark)}>Save as range</Button>
                <Button variant="ghost" size="sm" aria-label={`Forget the mark at ${markTime(mark.at)}`}
                  onClick={() => forget(songKey, mark.id)}>Forget</Button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {status && <p role="status">{status}</p>}
    </details>
  ) : null;
}
