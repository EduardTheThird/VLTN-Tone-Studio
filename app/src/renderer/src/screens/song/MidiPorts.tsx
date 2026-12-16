import { useState } from "react";
import { isElectron } from "@/host";
import { notifyError, notifySuccess } from "@/app/notify";
import { useDevice } from "@/state/device";
import { endpointLines, readEndpoints } from "@/song/performance/midi-endpoints";

/**
 * Spec 247: the MIDI ports the system lists, read on request inside the MIDI check. The read never shows a permission prompt,
 * and the list never switches an armed output or changes a setting.
 */
export function MidiPorts() {
  const [lines, setLines] = useState<string[] | null>(null);
  const [reading, setReading] = useState(false);
  const read = async () => {
    setReading(true);
    try {
      const { portName, status, mode } = useDevice.getState();
      setLines(endpointLines(await readEndpoints(navigator, isElectron), { portName, replied: status === "connected" && mode === "webmidi" }));
    } finally {
      setReading(false);
    }
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`${(lines ?? []).join("\n")}\n`);
      notifySuccess("MIDI port list copied");
    } catch (e) {
      notifyError("Couldn't copy the MIDI port list", e);
    }
  };
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <button className="rounded border border-seam px-3 py-1" disabled={reading} onClick={() => void read()}>
          {lines ? "List MIDI ports again" : "List MIDI ports"}
        </button>
        {lines && (
          <button className="rounded border border-seam px-3 py-1" onClick={() => void copy()}>
            Copy MIDI port list
          </button>
        )}
      </div>
      {lines && (
        <pre aria-label="MIDI ports" className="max-h-60 overflow-auto whitespace-pre-wrap text-xs">
          {lines.join("\n")}
        </pre>
      )}
    </div>
  );
}
