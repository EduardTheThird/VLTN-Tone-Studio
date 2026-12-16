import { useState } from "react";
import { Button } from "@/components/ui/button";
import { configuredPedals, usePedalLibrary } from "@/song/performance/pedal-library";
import { BLUETOOTH_PORT_ID, selectArmed, selectOutput, useSession, type PerformanceSession } from "@/song/performance/session";
import { deviceForPortName } from "@shared/devices";
import { CUE_OPERATIONS } from "@shared/hardware-evidence";
import { useDevice } from "@/state/device";
import { HardwareEvidence } from "@/screens/device/HardwareEvidence";

const hex = (bytes: number[]) => bytes.map((byte) => byte.toString(16).padStart(2, "0").toUpperCase()).join(" ");
const field = "w-20 rounded border border-seam bg-transparent p-2";

export function MidiDeviceCheck({ session }: { session: PerformanceSession }) {
  const access = useSession(session, (s) => s.access);
  const bluetooth = useSession(session, (s) => s.bluetooth);
  const output = useSession(session, selectOutput);
  const armed = useSession(session, selectArmed);
  const running = useSession(session, (s) => s.playing || s.starting || s.playlistPlaying);
  const inputId = useSession(session, (s) => s.inputId);
  useSession(session, (s) => s.portsVersion);
  const library = usePedalLibrary();
  const outputPedal = output?.name ? deviceForPortName(output.name) : null;
  const pedalFirmware = useDevice((s) => (outputPedal !== null && s.device === outputPedal ? s.firmware : null));
  const [channel, setChannel] = useState(16);
  const [note, setNote] = useState(60);
  const [result, setResult] = useState("");
  const valid = Number.isInteger(channel) && channel >= 1 && channel <= 16 && Number.isInteger(note) && note >= 0 && note <= 127;
  const messages = [[0x90 + channel - 1, note, 64], [0x80 + channel - 1, note, 0]];
  const active = (ports: Iterable<MIDIPort> | undefined) => [...(ports ?? [])].filter((port) => port.state === "connected");
  const outputs = active(access?.outputs.values());
  const inputs = active(access?.inputs.values());
  const names = (ports: MIDIPort[], kind: "input" | "output") => [
    ...ports.map((port) => (port.name || port.id) + (port.id === (kind === "input" ? inputId : output?.id) ? " (selected)" : "")),
    ...(bluetooth?.state === "connected" ? [`${bluetooth.name} (Bluetooth${bluetooth.id === (kind === "input" ? inputId : output?.id) ? ", selected" : ""})`] : []),
  ].join(", ") || "None enabled";

  return (
    <details className="space-y-2 rounded border border-seam p-3 text-sm">
      <summary className="cursor-pointer">MIDI device check</summary>
      <p>Inputs · {names(inputs, "input")}</p>
      <p>Outputs · {names(outputs, "output")}</p>
      <details>
        <summary className="cursor-pointer">Pedal channels and trigger CCs</summary>
        <ul className="space-y-1">
          {configuredPedals(library).map((pedal, index) => (
            <li key={index}>{pedal.name} · channel {pedal.channel}
              {pedal.triggers.length ? ` · CC ${[...new Set(pedal.triggers.map(([, cc]) => cc))].join(", ")}` : ""}
              {pedal.unassigned ? ` · ${pedal.unassigned} trigger assignments unset` : ""}
            </li>
          ))}
        </ul>
      </details>
      {output && (
        <details>
          <summary className="cursor-pointer">Cue checks on a real pedal</summary>
          <HardwareEvidence device={outputPedal} firmware={pedalFirmware} transport={output.id === BLUETOOTH_PORT_ID ? "bluetooth" : "usb"} only={CUE_OPERATIONS} title="Cue checks on a real pedal" />
        </details>
      )}
      <div className="flex flex-wrap items-end gap-2">
        <label className="grid gap-1">Test channel <input className={field} type="number" min="1" max="16" value={Number.isNaN(channel) ? "" : channel} onChange={(e) => setChannel(e.target.valueAsNumber)} /></label>
        <label className="grid gap-1">Test note <input className={field} type="number" min="0" max="127" value={Number.isNaN(note) ? "" : note} onChange={(e) => setNote(e.target.valueAsNumber)} /></label>
        <Button variant="outline" disabled={!valid || !armed || running || output?.state !== "connected"} onClick={() => {
          const current = session.store.getState();
          if (!selectArmed(current) || current.playing || current.starting || current.playlistPlaying) return;
          const at = performance.now();
          session.sendPerformance(messages[0], at, "MIDI device check");
          if (!selectArmed(session.store.getState())) return;
          session.sendPerformance(messages[1], at + 150, "MIDI device check");
          if (selectArmed(session.store.getState())) setResult(`Queued the test note for ${selectOutput(current)?.name ?? "the selected output"}.`);
        }}>Send test note</Button>
      </div>
      <p className="text-silkscreen-3">Stop playback and enable Send cues on the intended output. The test sends one note and a release 150 ms later.</p>
      {valid && <p className="font-mono">{messages.map(hex).join(" → ")}</p>}
      {result && <p role="status">{result}</p>}
    </details>
  );
}
