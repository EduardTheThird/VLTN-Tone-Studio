import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { downloadText } from "@/lib/download-text";
import { CONTROL_FILE_LIMIT, CONTROL_SETUP_LIMIT, controlSetup, parseControlSetup, readControlSetups, writeControlSetups, type ControlSetup } from "@/song/performance/control-setups";
import { useMidiConfiguration } from "@/song/performance/midi-configuration";
import { useSession, type PerformanceSession } from "@/song/performance/session";
import { SAVED_SETUPS_EVENT } from "@/song/performance/spare-kit";

const field = "rounded border border-seam bg-transparent p-2";

export function ControlSetups({ session }: { session: PerformanceSession }) {
  const [setups, setSetups] = useState(readControlSetups);
  const [name, setName] = useState("");
  const [selected, setSelected] = useState("");
  const [notice, setNotice] = useState("");
  const [problem, setProblem] = useState("");
  const [importing, setImporting] = useState(false);
  const pick = useRef<HTMLInputElement>(null);
  const stopped = useSession(session, (s) => !s.playing && !s.starting && !s.playlistPlaying);
  const setup = setups.find((item) => item.name === selected);
  useEffect(() => {
    const reload = () => setSetups(readControlSetups());
    window.addEventListener(SAVED_SETUPS_EVENT, reload);
    return () => window.removeEventListener(SAVED_SETUPS_EVENT, reload);
  }, []);

  function run(action: () => void) {
    setProblem("");
    setNotice("");
    try { action(); } catch (error) { setProblem(error instanceof Error ? error.message : String(error)); }
  }

  function save(next: ControlSetup) {
    if (setups.some((item) => item.name.toLowerCase() === next.name.toLowerCase())) throw new Error("A setup already uses that name.");
    if (setups.length >= CONTROL_SETUP_LIMIT) throw new Error(`Save up to ${CONTROL_SETUP_LIMIT} setups.`);
    if (new Blob([JSON.stringify(next)]).size > CONTROL_FILE_LIMIT) throw new Error("This setup is too large to share.");
    const updated = [...setups, next];
    writeControlSetups(updated);
    setSetups(updated);
    setSelected(next.name);
    setName("");
    setNotice(`Saved ${next.name}.`);
  }

  async function readFile(file: File) {
    setImporting(true);
    try {
      if (file.size > CONTROL_FILE_LIMIT) throw new Error("A control setup file must be 512 KB or smaller.");
      const raw: unknown = JSON.parse(await file.text());
      run(() => save(parseControlSetup(raw)));
    } catch (error) {
      run(() => { throw error; });
    } finally {
      setImporting(false);
    }
  }

  return (
    <details className="space-y-2 rounded border border-seam p-3 text-sm">
      <summary className="cursor-pointer">Saved MIDI control setups</summary>
      <p className="text-silkscreen-3">
        Save bindings, macros, song-trigger preferences, Valeton tempo and timecode. Applying a setup replaces those settings and disarms the output.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <input aria-label="New MIDI control setup name" placeholder="New setup name" className={field} value={name} maxLength={64} onChange={(e) => setName(e.target.value)} />
        <Button variant="outline" disabled={importing || !name.trim()} onClick={() => run(() => save(controlSetup(name, useMidiConfiguration.getState())))}>Save current setup</Button>
        <Button variant="outline" disabled={importing} onClick={() => pick.current?.click()}>Import setup…</Button>
        <input ref={pick} type="file" accept=".json,application/json" hidden onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) void readFile(file);
        }} />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <select aria-label="Saved MIDI control setup" className={field} value={selected} onChange={(e) => setSelected(e.target.value)}>
          <option value="">Select a setup…</option>
          {setups.map((item) => <option key={item.name} value={item.name}>{item.name}</option>)}
        </select>
        <Button variant="outline" disabled={!setup || !stopped || importing} onClick={() => run(() => {
          const { playing, starting, playlistPlaying } = session.store.getState();
          if (!setup || playing || starting || playlistPlaying) return;
          useMidiConfiguration.getState().update({ ...setup.settings, sendCues: { on: false, outputId: "" } });
          session.setArmed(false);
          setNotice(`Applied ${setup.name}. Check its mappings before enabling Send cues.`);
        })}>Apply setup</Button>
        <Button variant="outline" disabled={!setup || importing} onClick={() => setup && downloadText(setup.name + " MIDI setup", "json", JSON.stringify(setup, null, 2), "application/json")}>Export setup</Button>
        <Button variant="ghost" disabled={!setup || importing} onClick={() => run(() => {
          const updated = setups.filter((item) => item !== setup);
          writeControlSetups(updated);
          setSetups(updated);
          setSelected("");
          setNotice("Saved setup removed.");
        })}>Remove saved setup</Button>
      </div>
      {notice && <p role="status">{notice}</p>}
      {problem && <p role="alert">{problem}</p>}
    </details>
  );
}
