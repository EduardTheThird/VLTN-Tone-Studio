import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { downloadText } from "@/lib/download-text";
import { readLayouts, writeLayouts } from "@/song/audio/output-layouts";
import { useOutputSettings } from "@/song/audio/output-settings";
import { listOutputDevices, type OutputDevice } from "@/song/audio/outputs";
import { readControlSetups, writeControlSetups } from "@/song/performance/control-setups";
import { useMidiConfiguration } from "@/song/performance/midi-configuration";
import { useSession, type PerformanceSession } from "@/song/performance/session";
import {
  SAVED_SETUPS_EVENT, SPARE_KIT_LIMIT, SPARE_STATUS_WORDS, addSpareKit, buildSpareKit, parseSpareKit, spareCheck, spareKitFile, spareLayoutName, spareWorksheet,
  type SpareKit,
} from "@/song/performance/spare-kit";

const field = "rounded border border-seam bg-transparent p-2";

/** Save a kit for a spare computer, or check one on this computer and add its layout and controls without applying them (spec 248). */
export function SpareComputerKit({ session }: { session: PerformanceSession }) {
  const outputs = useOutputSettings((s) => s.config);
  const midi = useMidiConfiguration();
  const access = useSession(session, (s) => s.access);
  useSession(session, (s) => s.portsVersion);
  const [devices, setDevices] = useState<OutputDevice[]>([]);
  const [name, setName] = useState("");
  const [kit, setKit] = useState<SpareKit | null>(null);
  const [status, setStatus] = useState("");
  const pick = useRef<HTMLInputElement>(null);
  useEffect(() => {
    let live = true;
    void listOutputDevices().then((list) => live && setDevices(list ?? []));
    return () => { live = false; };
  }, []);

  function run(action: () => void) {
    try { action(); } catch (error) { setStatus(error instanceof Error ? error.message : String(error)); }
  }
  async function readFile(file: File) {
    setKit(null);
    try {
      if (file.size > SPARE_KIT_LIMIT) throw new Error("A spare computer kit must be 768 KB or smaller.");
      setKit(parseSpareKit(JSON.parse(await file.text())));
      setStatus("");
    } catch (error) {
      setStatus(error instanceof SyntaxError ? "Choose a spare computer kit saved from Tone Studio." : error instanceof Error ? error.message : String(error));
    }
  }
  const rows = kit ? spareCheck(kit, { audio: devices, midiOutputs: [...(access?.outputs.values() ?? [])], midiInputs: [...(access?.inputs.values() ?? [])] }) : [];
  return (
    <details className="space-y-2 rounded border border-seam p-3 text-sm">
      <summary className="cursor-pointer">Spare computer kit</summary>
      <p className="text-silkscreen-3">
        Keep a second computer ready for the show. The kit carries this computer's outputs, MIDI ports, pedal and controls, with a worksheet for
        mapping the devices. Export the set from Playlists and copy it with the kit. Send cues, permissions and pairings stay behind, so the spare starts silent.
      </p>
      <div className="flex flex-wrap gap-2">
        <input aria-label="Kit name" className={field} value={name} maxLength={48} onChange={(event) => setName(event.target.value)} placeholder="Kit name, such as Friday show" />
        <Button variant="outline" disabled={!name.trim()} onClick={() => run(() => {
          const made = buildSpareKit(name, outputs, midi);
          downloadText(made.name + " spare kit", "json", spareKitFile(made), "application/json");
          setStatus(`Saved the ${made.name} kit.`);
        })}>Save kit</Button>
        <Button variant="outline" disabled={!name.trim()} onClick={() => run(() => {
          const made = buildSpareKit(name, outputs, midi);
          downloadText(made.name + " spare worksheet", "md", spareWorksheet(made));
          setStatus(`Saved the ${made.name} worksheet.`);
        })}>Save worksheet</Button>
        <Button variant="outline" onClick={() => pick.current?.click()}>Check a kit on this computer…</Button>
        <input ref={pick} type="file" accept=".json,application/json" hidden aria-label="Spare computer kit file" onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void readFile(file);
        }} />
      </div>
      {kit && (
        <div className="space-y-2">
          <p>{kit.name}, made on {kit.created.slice(0, 10)}. Pedal: {kit.midi.pedal || "none chosen"}.</p>
          <table className="w-full text-left">
            <thead><tr><th>Role</th><th>On the show computer</th><th>Here</th></tr></thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.role}>
                  <td>{row.role}</td>
                  <td>{row.show}</td>
                  <td>{row.status === "found" ? `Found: ${row.here}` : SPARE_STATUS_WORDS[row.status]}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <Button variant="outline" onClick={() => run(() => {
            const added = addSpareKit(kit, readLayouts(), readControlSetups());
            writeLayouts(added.layouts);
            writeControlSetups(added.setups);
            window.dispatchEvent(new Event(SAVED_SETUPS_EVENT));
            setStatus(`Added the layout "${spareLayoutName(kit)}" and the control setup "${kit.controls.name}"${added.replaced.length ? `, replacing the saved ${added.replaced.join(" and ")} of the same name` : ""}. `
              + "Apply them in Saved output layouts and Control setups when you are ready, then run a line check. Stop the show computer sending before you turn on Send cues here.");
          })}>Add layout and controls to this computer</Button>
        </div>
      )}
      {status && <p role="status">{status}</p>}
    </details>
  );
}
