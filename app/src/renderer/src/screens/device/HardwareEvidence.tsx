import { profileFor, type DeviceKey } from "@shared/devices";
import { evidenceFor, type EvidenceLevel, type EvidenceOperation, type EvidenceTransport } from "@shared/hardware-evidence";

const LEVEL_WORDS: Record<EvidenceLevel, string> = {
  documented: "Documented",
  simulated: "Simulated only",
  observed: "Observed on one setup",
  failed: "Failed",
  unknown: "Unknown",
  unavailable: "Off on purpose",
};

const LEVEL_CLASS: Record<EvidenceLevel, string> = {
  documented: "text-silkscreen-2",
  simulated: "text-silkscreen-3",
  observed: "text-led-on",
  failed: "text-led-fault",
  unknown: "text-led-warn",
  unavailable: "text-silkscreen-3",
};

const LINK_WORDS: Record<EvidenceTransport | "simulated", string> = { usb: "USB", bluetooth: "Bluetooth", simulated: "Simulated pedal" };

/** How sure each hardware result is for one pedal, firmware and link (spec 245). */
export function HardwareEvidence({
  device,
  firmware,
  transport,
  only,
  title = "What has been checked on a real pedal",
}: {
  device: DeviceKey | null;
  firmware: string | null;
  transport: EvidenceTransport | "simulated";
  only?: readonly EvidenceOperation[];
  title?: string;
}) {
  const lines = evidenceFor({ device, firmware, transport, only });
  const model = device ? profileFor(device).name : "Pedal not identified";
  return (
    <section aria-label={title} className="space-y-2 text-sm">
      <h3 className="font-semibold">{title}</h3>
      <p className="text-silkscreen-3">
        {model} · {firmware ? `firmware ${firmware}` : "firmware not read yet"} · {LINK_WORDS[transport]}
      </p>
      <ul className="space-y-1">
        {lines.map((line) => (
          <li key={line.operation} data-level={line.level}>
            <span className="font-medium">{line.label}</span> · <span className={LEVEL_CLASS[line.level]}>{LEVEL_WORDS[line.level]}</span> · {line.text}
          </li>
        ))}
      </ul>
      <p className="text-xs text-silkscreen-3">A feature in the support table, or a firmware version, is not a hardware pass. A failure stays listed beside a later pass.</p>
    </section>
  );
}
