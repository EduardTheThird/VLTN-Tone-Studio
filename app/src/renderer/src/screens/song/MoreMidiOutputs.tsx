import { useState } from "react";
import { Button } from "@/components/ui/button";
import { HelpNote } from "@/components/ui/help-note";
import { useMidiConfiguration } from "@/song/performance/midi-configuration";
import { MAX_DESTINATIONS, roleFor, type MidiDestination } from "@/song/performance/midi-destinations";
import { BLUETOOTH_PORT_ID, useSession, type PerformanceSession } from "@/song/performance/session";
import type { DestinationView } from "@/song/performance/session-destinations";

const field = "rounded border border-seam bg-transparent p-2";

/** What an output's row says, in words a performer can act on. */
export function destinationStatus(d: MidiDestination, view: DestinationView | undefined): string {
  if (!view || view.state === "gone") return `${view?.reason || "Enable USB / system MIDI to use it."} Its cues are held.`;
  if (view.state === "check") return "Connected. Check the device, then send to it again.";
  return view.state === "on" ? `Cues written >${d.role} go here.` : "Off. Its cues are held.";
}

/** Named MIDI outputs besides the main one, each on its own port: lights, a looper, a second pedalboard (spec 229). */
export function MoreMidiOutputs({ session }: { session: PerformanceSession }) {
  const destinations = useMidiConfiguration((s) => s.destinations);
  const update = useMidiConfiguration((s) => s.update);
  const views = useSession(session, (s) => s.destinations);
  const access = useSession(session, (s) => s.access);
  const mainPort = useSession(session, (s) => s.portId);
  const mainClock = useSession(session, (s) => s.clock);
  const busy = useSession(session, (s) => s.playing || s.starting);
  useSession(session, (s) => s.portsVersion);
  const [name, setName] = useState("");
  const [problem, setProblem] = useState("");
  const ports = [...(access?.outputs.values() ?? [])].filter((port) => port.state === "connected");
  const change = (role: string, patch: Partial<MidiDestination>) => update({ destinations: destinations.map((d) => (d.role === role ? { ...d, ...patch } : d)) });
  const add = () => {
    try {
      const label = name.trim().slice(0, 32);
      const role = roleFor(label, destinations);
      update({ destinations: [...destinations, { role, label, port: null, clock: false, send: false }] });
      setName("");
      setProblem("");
    } catch (error) {
      setProblem(error instanceof Error ? error.message : String(error));
    }
  };
  return (
    <details className="space-y-2 rounded border border-seam p-3 text-sm">
      <summary className="cursor-pointer">
        More MIDI outputs{destinations.length ? ` · ${destinations.map((d) => `${d.label} ${views.find((view) => view.role === d.role)?.state === "on" ? "on" : "off"}`).join(", ")}` : ""}
      </summary>
      <p className="text-silkscreen-3">
        Lights, a looper or a second board on its own port. Each output keeps its own timing, so one that is unplugged or slow never holds up the others.
      </p>
      <ul aria-label="More MIDI outputs" className="space-y-2">
        {destinations.map((d) => {
          const view = views.find((item) => item.role === d.role);
          const sending = view?.state === "on";
          return (
            <li key={d.role} className="space-y-1 rounded border border-seam p-2">
              <div className="flex flex-wrap items-center gap-3">
                <strong>{d.label}</strong>
                <code>&gt;{d.role}</code>
                <select
                  aria-label={`Port for ${d.label}`}
                  className={field}
                  disabled={busy}
                  value={ports.some((port) => port.id === d.port?.id) ? d.port!.id : ""}
                  onChange={(event) => {
                    const port = ports.find((item) => item.id === event.target.value);
                    change(d.role, { port: port ? { id: port.id, name: port.name || "", transport: "system" } : null, send: false });
                  }}
                >
                  <option value="">{d.port ? `${d.port.name} (not connected)` : "Select port…"}</option>
                  {ports.map((port) => (
                    <option key={port.id} value={port.id} disabled={port.id === mainPort}>
                      {port.name}
                      {port.id === mainPort ? " (main output)" : ""}
                    </option>
                  ))}
                </select>
                <label>
                  <input type="checkbox" checked={sending} disabled={!view || view.state === "gone"} onChange={(event) => session.destinations.setSending(d.role, event.target.checked)} />{" "}
                  Send to {d.label}
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={d.clock}
                    disabled={busy}
                    onChange={(event) => update({ destinations: destinations.map((item) => ({ ...item, clock: item.role === d.role && event.target.checked })) })}
                  />{" "}
                  MIDI clock
                </label>
                <Button variant="ghost" disabled={busy} aria-label={`Remove ${d.label}`} onClick={() => update({ destinations: destinations.filter((item) => item.role !== d.role) })}>
                  Remove
                </Button>
              </div>
              <p role="status" className={view?.state === "on" || view?.state === "off" ? "text-silkscreen-3" : "text-led-warn"}>
                {destinationStatus(d, view)}
                {d.clock && mainClock ? " App clock goes to the main output, so it is not sent here." : ""}
              </p>
            </li>
          );
        })}
      </ul>
      {destinations.length < MAX_DESTINATIONS && (
        <div className="flex flex-wrap items-center gap-2">
          <input aria-label="New MIDI output name" placeholder="Name, such as Lights" className={field} maxLength={32} value={name} onChange={(event) => setName(event.target.value)} />
          <Button variant="outline" disabled={!name.trim() || busy} onClick={add}>
            Add output
          </Button>
        </div>
      )}
      {problem && <p role="alert">{problem}</p>}
      <HelpNote>
        <p>
          Write the name before the command, such as {"{midi:>lights pc 1 5}"}, or choose it under Goes to in Song MIDI cues. Cues with no name go to the main
          output as before. {mainPort === BLUETOOTH_PORT_ID ? "The main output can stay on Bluetooth while these use USB. " : ""}Panic turns every output off.
        </p>
      </HelpNote>
    </details>
  );
}
