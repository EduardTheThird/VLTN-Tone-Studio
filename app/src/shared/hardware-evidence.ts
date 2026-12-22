// What has actually been checked on a real pedal, kept apart from what the app supports (spec 245).
// A green support table says a feature exists; it does not say a unit passed. These records are the
// reviewed hardware results, and evidenceFor() says for one pedal, firmware and link how sure each result is.
// Only reviewed facts go in HARDWARE_RESULTS: a version string or a simulated run is never a pass.
import { PROFILES, type DeviceKey } from "./devices";

export type EvidenceLevel = "documented" | "simulated" | "observed" | "failed" | "unknown" | "unavailable";
export type EvidenceTransport = "usb" | "bluetooth";
export type EvidenceOperation = "backup" | "writes" | "editor-link" | "patch-changes" | "tempo" | "clock" | "packed";

export interface HardwareResult {
  device: DeviceKey;
  firmware: string;
  transport: EvidenceTransport;
  operation: EvidenceOperation;
  result: "passed" | "failed";
  /** ISO date of the check */
  date: string;
  /** The rig as it was set up, e.g. "GP-180 + TimeLine" */
  rig: string;
  /** What happened, in a sentence */
  note: string;
  /** The app build checked, when it was written down */
  build?: string;
}

/** Reviewed hardware results, from the Performance guide's Hardware results (Eduard's rig). */
export const HARDWARE_RESULTS: readonly HardwareResult[] = Object.freeze([
  { device: "gp180", firmware: "1.1.1", transport: "usb", operation: "backup", result: "passed", date: "2026-10-21", rig: "GP-180", note: "Inspection and a full 200-preset backup." },
  { device: "gp180", firmware: "1.1.1", transport: "usb", operation: "writes", result: "passed", date: "2026-10-26", rig: "GP-180", note: "Preset writes from the editor." },
  { device: "gp180", firmware: "1.1.1", transport: "bluetooth", operation: "editor-link", result: "failed", date: "2026-10-21", rig: "GP-180", note: "The editor hello connected but got no reply." },
  { device: "gp180", firmware: "1.1.1", transport: "bluetooth", operation: "patch-changes", result: "passed", date: "2026-10-22", rig: "GP-180 + TimeLine", note: "Patches 15, 16 and 13 changed on time, and a seek did not replay cues." },
  { device: "gp180", firmware: "1.1.1", transport: "bluetooth", operation: "tempo", result: "passed", date: "2026-10-22", rig: "GP-180 + TimeLine", note: "120 and 141 BPM held steady." },
  { device: "gp180", firmware: "1.1.1", transport: "usb", operation: "tempo", result: "passed", date: "2026-10-22", rig: "GP-180 + TimeLine", note: "90 and 120 BPM held steady." },
  { device: "gp180", firmware: "1.1.1", transport: "bluetooth", operation: "clock", result: "failed", date: "2026-10-22", rig: "GP-180 + TimeLine", note: "Large tempo jumps." },
  { device: "gp180", firmware: "1.1.1", transport: "usb", operation: "clock", result: "failed", date: "2026-10-22", rig: "GP-180 + TimeLine", note: "Drift of about 3 BPM (119 to 122 at 120)." },
  { device: "gp180", firmware: "1.1.1", transport: "bluetooth", operation: "packed", result: "failed", date: "2026-10-28", rig: "GP-180", note: "2 of 17 pairs arrived out of order.", build: "before the ordering fix" },
  { device: "gp180", firmware: "1.1.1", transport: "bluetooth", operation: "packed", result: "passed", date: "2026-10-28", rig: "GP-180", note: "17 of 17 pairs arrived in order.", build: "after the ordering fix" },
] satisfies HardwareResult[]);

/** What a maker's document describes for a model: documented, not checked. */
interface DocumentedFact {
  devices: readonly DeviceKey[];
  operations: readonly EvidenceOperation[];
  firmware: string;
  source: string;
}

const DOCUMENTED: readonly DocumentedFact[] = [
  { devices: ["gp150", "gp180"], operations: ["patch-changes", "tempo"], firmware: "1.1.1", source: "the GP-180 MIDI List for firmware 1.1.1" },
];

/** Off on purpose, whatever a result says. */
interface Policy {
  devices: readonly DeviceKey[];
  transport: EvidenceTransport;
  operations: readonly EvidenceOperation[];
  reason: string;
}

const POLICIES: readonly Policy[] = [
  { devices: ["gp150", "gp180"], transport: "bluetooth", operations: ["backup", "writes"], reason: "Bluetooth cannot edit the pedal. Use USB for presets and settings." },
];

export const OPERATION_LABELS: Readonly<Record<EvidenceOperation, string>> = {
  backup: "Read and back up presets",
  writes: "Editor writes",
  "editor-link": "Editor connection",
  "patch-changes": "Timed patch changes",
  tempo: "One-time tempo",
  clock: "Continuous MIDI clock",
  packed: "Several commands in one Bluetooth packet",
};

/** Operations that apply to a pedal on a link, in display order. */
export function operationsFor(device: DeviceKey | null, transport: EvidenceTransport | "simulated"): EvidenceOperation[] {
  const bluetooth = transport === "bluetooth";
  const gp150 = device !== null && PROFILES[device]?.family === "gp150";
  return (Object.keys(OPERATION_LABELS) as EvidenceOperation[]).filter((op) =>
    op === "editor-link" || op === "packed" ? bluetooth && gp150 : true,
  );
}

/** Performance operations only (cues and tempo), for the song's MIDI check. */
export const CUE_OPERATIONS: readonly EvidenceOperation[] = ["patch-changes", "tempo", "clock", "packed"];

export interface EvidenceLine {
  operation: EvidenceOperation;
  label: string;
  level: EvidenceLevel;
  text: string;
  /** The results behind the line, newest first */
  results: readonly HardwareResult[];
}

export interface EvidenceQuery {
  /** null when the pedal is not identified */
  device: DeviceKey | null;
  /** What the pedal reports; null before it is read */
  firmware: string | null;
  transport: EvidenceTransport | "simulated";
  /** Limit to these operations */
  only?: readonly EvidenceOperation[];
  /** The reviewed results to read (HARDWARE_RESULTS unless a test passes others) */
  results?: readonly HardwareResult[];
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "22 Oct 2026" from "2026-10-22". */
export function evidenceDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

const where = (r: HardwareResult) => `${r.rig}, firmware ${r.firmware}, ${evidenceDate(r.date)}${r.build ? `, ${r.build}` : ""}`;

/** How sure each result is for this pedal, firmware and link. A failure is never hidden by a pass beside it. */
export function evidenceFor(query: EvidenceQuery): EvidenceLine[] {
  const { device, firmware, transport } = query;
  const ops = operationsFor(device, transport).filter((op) => !query.only || query.only.includes(op));
  return ops.map((operation) => {
    const line = (level: EvidenceLevel, text: string, results: readonly HardwareResult[] = []): EvidenceLine => ({
      operation,
      label: OPERATION_LABELS[operation],
      level,
      text,
      results,
    });
    if (device === null || !PROFILES[device]) return line("unknown", "The pedal is not identified, so no hardware result applies.");
    if (transport === "simulated") return line("simulated", "Simulated pedal: this shows the app's behaviour, not a real unit.");
    const policy = POLICIES.find((p) => p.devices.includes(device) && p.transport === transport && p.operations.includes(operation));
    if (policy) return line("unavailable", `Off on purpose. ${policy.reason}`);

    const results = (query.results ?? HARDWARE_RESULTS).filter((r) => r.device === device && r.transport === transport && r.operation === operation)
      .map((r, i) => ({ r, i }))
      .sort((a, b) => (a.r.date === b.r.date ? b.i - a.i : a.r.date < b.r.date ? 1 : -1))
      .map(({ r }) => r);
    if (results.length) {
      // A check on the firmware this pedal runs says more than a newer one on another firmware.
      const latest = results.find((r) => r.firmware === firmware) ?? results[0];
      const same = results.filter((r) => r.firmware === latest.firmware);
      const failure = same.find((r) => r.result === "failed") ?? results.find((r) => r.result === "failed");
      const pass = same.find((r) => r.result === "passed") ?? results.find((r) => r.result === "passed");
      const other = latest.result === "passed" ? failure : pass;
      const beside = other ? ` ${other.date > latest.date ? "Later" : "Earlier"} it ${other.result} (${where(other)}): ${other.note}` : "";
      if (firmware !== null && latest.firmware !== firmware) {
        return line("unknown", `Checked only on firmware ${latest.firmware}, and this pedal reports ${firmware}.${beside}`, results);
      }
      const unread = firmware === null ? " This pedal's firmware is not read yet." : "";
      if (latest.result === "failed") return line("failed", `Failed (${where(latest)}): ${latest.note}${beside}${unread}`, results);
      return line("observed", `Passed on one setup (${where(latest)}): ${latest.note}${beside}${unread}`, results);
    }
    const doc = DOCUMENTED.find((d) => d.devices.includes(device) && d.operations.includes(operation));
    if (doc) {
      const mismatch = firmware !== null && firmware !== doc.firmware ? ` That list is for firmware ${doc.firmware}, and this pedal reports ${firmware}.` : "";
      return line("documented", `Described in ${doc.source}, not checked on a real ${PROFILES[device].name}.${mismatch}`);
    }
    return line("simulated", `Not checked on a real ${PROFILES[device].name}. Only the simulator and tests cover it.`);
  });
}

/** One row per result, for the Performance guide's Hardware results table. */
export function hardwareResultsTable(results: readonly HardwareResult[] = HARDWARE_RESULTS): string {
  const rows = results.map((r) => {
    const link = r.transport === "usb" ? "USB" : "Bluetooth";
    const outcome = `${r.result === "passed" ? "Passed" : "Failed"}${r.build ? ` ${r.build}` : ""}.`;
    return `| ${evidenceDate(r.date)} | ${r.rig}, ${link} | ${OPERATION_LABELS[r.operation]} | ${outcome} ${r.note} |`;
  });
  return ["| Date | Rig and link | Check | Result |", "| --- | --- | --- | --- |", ...rows].join("\n");
}
