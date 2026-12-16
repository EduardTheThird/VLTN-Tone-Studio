// Spec 247: the MIDI endpoints in the diagnostic report. A port can be listed after a driver change and still fail an editor
// session, so the report keeps apart what the system lists, what the app may use, how inputs and outputs pair up, and whether
// the pedal was actually heard. It never names a cause it cannot see: a silent port may be busy in another app, which says
// nothing about MIDI 2.0. Reading the list never asks the user for permission.

export interface EndpointPort {
  name: string;
  manufacturer: string;
  state: string;
  connection: string;
}

export type MidiPermission = "granted" | "prompt" | "denied" | "unknown";

export interface EndpointSnapshot {
  webmidi: boolean;
  permission: MidiPermission;
  /** Whether the access the app holds includes SysEx; null when no access was read */
  sysex: boolean | null;
  /** null when the list was not read (no permission yet, or the read failed) */
  inputs: EndpointPort[] | null;
  outputs: EndpointPort[] | null;
}

interface MidiNavigator {
  requestMIDIAccess?: (options?: { sysex?: boolean }) => Promise<MIDIAccess>;
  permissions?: { query: (descriptor: { name: "midi"; sysex?: boolean }) => Promise<{ state: string }> };
}

const portOf = (port: MIDIPort): EndpointPort => ({
  name: port.name ?? "",
  manufacturer: port.manufacturer ?? "",
  state: port.state,
  connection: port.connection,
});

/**
 * Reads the endpoints the system lists. The list is read only when that cannot show a permission prompt: on the desktop app,
 * which grants MIDI itself, or once the browser already granted it.
 */
export async function readEndpoints(nav: MidiNavigator, desktop: boolean): Promise<EndpointSnapshot> {
  if (typeof nav.requestMIDIAccess !== "function") return { webmidi: false, permission: "unknown", sysex: null, inputs: null, outputs: null };
  let permission: MidiPermission = "unknown";
  try {
    const state = (await nav.permissions?.query({ name: "midi", sysex: true }))?.state;
    if (state === "granted" || state === "prompt" || state === "denied") permission = state;
  } catch {
    permission = "unknown";
  }
  if (!desktop && permission !== "granted") return { webmidi: true, permission, sysex: null, inputs: null, outputs: null };
  try {
    const access = await nav.requestMIDIAccess({ sysex: true });
    return {
      webmidi: true,
      permission: desktop && permission !== "denied" ? "granted" : permission,
      sysex: access.sysexEnabled,
      inputs: [...access.inputs.values()].map(portOf),
      outputs: [...access.outputs.values()].map(portOf),
    };
  } catch {
    return { webmidi: true, permission: permission === "unknown" ? "denied" : permission, sysex: null, inputs: null, outputs: null };
  }
}

const PERMISSION_TEXT: Record<MidiPermission, string> = {
  granted: "granted",
  prompt: "not asked yet (the browser asks on Connect)",
  denied: "denied (allow MIDI devices in the site settings)",
  unknown: "unknown",
};

function portLine(port: EndpointPort, partner: boolean, partnerKind: string): string {
  const maker = port.manufacturer.trim() || "maker not reported";
  return `  "${port.name || "(no name)"}": ${maker}; ${port.state}, ${port.connection}; ${partnerKind} with the same name: ${partner ? "yes" : "no"}`;
}

function duplicates(ports: EndpointPort[], kind: string): string[] {
  const counts = new Map<string, number>();
  for (const port of ports) counts.set(port.name, (counts.get(port.name) ?? 0) + 1);
  return [...counts]
    .filter(([, n]) => n > 1)
    .map(([name, n]) => `  ${n} ${kind} share the name "${name || "(no name)"}": a port chosen by name may open either one.`);
}

/** The report lines. `observed`: the pedal's port and whether the pedal answered on it this session; left out where the app has no editor connection. */
export function endpointLines(snapshot: EndpointSnapshot, observed?: { portName: string | null; replied: boolean }): string[] {
  const lines = ["MIDI endpoints:", `  Web MIDI: ${snapshot.webmidi ? "available" : "unavailable in this window"}`];
  if (!snapshot.webmidi) return lines;
  lines.push(`  MIDI permission: ${PERMISSION_TEXT[snapshot.permission]}`);
  lines.push(`  SysEx: ${snapshot.sysex === null ? "not read" : snapshot.sysex ? "granted" : "not granted"}`);
  lines.push("  MIDI 2.0 negotiation: not exposed to the app; it sends MIDI 1.0 messages on every port");
  const { inputs, outputs } = snapshot;
  if (!inputs || !outputs) {
    lines.push("  Ports: not listed (the app would have to ask for MIDI permission first)");
  } else {
    const inputNames = new Set(inputs.map((port) => port.name));
    const outputNames = new Set(outputs.map((port) => port.name));
    lines.push(`  Outputs (${outputs.length}):`, ...outputs.map((port) => `  ${portLine(port, inputNames.has(port.name), "input")}`));
    lines.push(`  Inputs (${inputs.length}):`, ...inputs.map((port) => `  ${portLine(port, outputNames.has(port.name), "output")}`));
    const same = [...duplicates(outputs, "outputs"), ...duplicates(inputs, "inputs")];
    if (same.length) lines.push("  Same names:", ...same.map((line) => `  ${line}`));
  }
  if (!observed) return lines;
  lines.push(
    `  Pedal reply: ${
      observed.replied
        ? `heard on "${observed.portName ?? "the pedal's port"}"`
        : observed.portName
          ? `none heard on "${observed.portName}" (a listed port can still be held by another app)`
          : "none heard this session"
    }`,
  );
  return lines;
}
