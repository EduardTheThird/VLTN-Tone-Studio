// A spare computer kit (spec 248 phase 1): what a second computer needs, besides the set backup, to play the same show. It carries the
// output layout, the MIDI ports by name, the pedal choice and the control setup, and a worksheet for mapping the devices by hand. It never
// carries Send cues, permissions, pairings or anything that would let the spare send to the rig on its own: the spare starts silent.
import { LAYOUT_FILE_FORMAT, LAYOUT_LIMIT, parseLayoutFile, type OutputLayout } from "@/song/audio/output-layouts";
import { BUS_LABELS, BUS_NAMES, type OutputConfig, type OutputDevice } from "@/song/audio/outputs";
import { CONTROL_SETUP_LIMIT, controlSetup, parseControlSetup, type ControlSetup } from "./control-setups";
import type { MidiConfiguration, PortChoice } from "./midi-configuration";

export const SPARE_KIT_FORMAT = "vltn-spare-kit-v1";
export const SPARE_KIT_LIMIT = 768 * 1024;
const NAME_LIMIT = 48;

export interface SparePort { name: string; transport: PortChoice["transport"] }
export interface SpareKit {
  format: typeof SPARE_KIT_FORMAT;
  name: string;
  /** When the kit was made, as an ISO time. */
  created: string;
  outputs: OutputConfig;
  midi: { output: SparePort | null; input: SparePort | null; pedal: string };
  controls: ControlSetup;
}

const port = (choice: PortChoice | null): SparePort | null => choice ? { name: choice.name, transport: choice.transport } : null;

/** The kit for this computer's outputs and MIDI setup. */
export function buildSpareKit(name: string, outputs: OutputConfig, midi: MidiConfiguration, created = new Date()): SpareKit {
  const title = name.trim();
  if (!title || title.length > NAME_LIMIT) throw new Error(`Give the kit a name of 1 to ${NAME_LIMIT} characters.`);
  return {
    format: SPARE_KIT_FORMAT,
    name: title,
    created: created.toISOString(),
    outputs: structuredClone(outputs),
    midi: { output: port(midi.output), input: port(midi.input), pedal: midi.pedal },
    controls: controlSetup(title, midi),
  };
}

export function spareKitFile(kit: SpareKit): string {
  return JSON.stringify(kit, null, 2);
}

function parsePort(raw: unknown): SparePort | null {
  if (raw === null) return null;
  const { name, transport } = (raw ?? {}) as Partial<SparePort>;
  if (typeof name !== "string" || !name || name.length > 256 || (transport !== "system" && transport !== "bluetooth")) {
    throw new Error("The kit has an invalid MIDI port.");
  }
  return { name, transport };
}

/** A kit read from a file. A newer kit, a missing part or a bad value is refused with a reason. */
export function parseSpareKit(raw: unknown): SpareKit {
  const kit = (raw ?? {}) as Partial<SpareKit>;
  if (typeof kit.format === "string" && /^vltn-spare-kit-v\d+$/.test(kit.format) && kit.format !== SPARE_KIT_FORMAT) {
    throw new Error("This kit was made by a newer version. Update Tone Studio on this computer, then import it again.");
  }
  if (kit.format !== SPARE_KIT_FORMAT) throw new Error("Choose a spare computer kit saved from Tone Studio.");
  const name = typeof kit.name === "string" ? kit.name.trim() : "";
  if (!name || name.length > NAME_LIMIT) throw new Error(`The kit needs a name of 1 to ${NAME_LIMIT} characters.`);
  if (typeof kit.created !== "string" || Number.isNaN(Date.parse(kit.created))) throw new Error("The kit has no valid date.");
  const layout = parseLayoutFile({ format: LAYOUT_FILE_FORMAT, name, config: kit.outputs });
  const midi = (kit.midi ?? {}) as Partial<SpareKit["midi"]>;
  if (typeof midi.pedal !== "string" || midi.pedal.length > 64) throw new Error("The kit has an invalid pedal choice.");
  return {
    format: SPARE_KIT_FORMAT,
    name,
    created: new Date(kit.created).toISOString(),
    outputs: layout.config,
    midi: { output: parsePort(midi.output ?? null), input: parsePort(midi.input ?? null), pedal: midi.pedal },
    controls: parseControlSetup(kit.controls),
  };
}

export type SpareStatus = "found" | "missing" | "several" | "default" | "pair first";
export interface SpareRow {
  role: string;
  /** What the show computer used. */
  show: string;
  /** What this computer has for it, when exactly one matches. */
  here: string | null;
  status: SpareStatus;
}

interface PortLike { id: string; name?: string | null; state: string }

function audioRow(role: string, saved: OutputDevice, devices: readonly OutputDevice[]): SpareRow {
  if (!saved.deviceId) return { role, show: "System default", here: "System default", status: "default" };
  const exact = devices.find(({ deviceId }) => deviceId === saved.deviceId);
  const named = devices.filter(({ label }) => !!saved.label && label === saved.label);
  const match = exact ?? (named.length === 1 ? named[0] : undefined);
  return { role, show: saved.label || "Unnamed device", here: match ? match.label || match.deviceId : null, status: match ? "found" : named.length > 1 ? "several" : "missing" };
}

function midiRow(role: string, saved: SparePort, ports: readonly PortLike[]): SpareRow {
  if (saved.transport === "bluetooth") return { role, show: `${saved.name} (Bluetooth)`, here: null, status: "pair first" };
  const named = ports.filter((p) => p.state === "connected" && p.name === saved.name);
  return { role, show: saved.name, here: named.length === 1 ? saved.name : null, status: named.length === 1 ? "found" : named.length > 1 ? "several" : "missing" };
}

/** Each device the show used, and whether this computer has one, and only one, that matches it. Ports are matched by name only. */
export function spareCheck(kit: SpareKit, here: { audio: readonly OutputDevice[]; midiOutputs: readonly PortLike[]; midiInputs: readonly PortLike[] }): SpareRow[] {
  return [
    audioRow("Main audio", kit.outputs, here.audio),
    ...(kit.outputs.clickDevice ? [audioRow("Click audio", kit.outputs.clickDevice, here.audio)] : []),
    ...(kit.midi.output ? [midiRow("MIDI output", kit.midi.output, here.midiOutputs)] : []),
    ...(kit.midi.input ? [midiRow("MIDI input", kit.midi.input, here.midiInputs)] : []),
  ];
}

export const SPARE_STATUS_WORDS: Record<SpareStatus, string> = {
  found: "Found",
  missing: "Not connected here. Plug it in, or choose a replacement when you apply the layout.",
  several: "More than one device has this name. Choose one when you apply the layout.",
  default: "Uses this computer's default output",
  "pair first": "Pair it with this computer first",
};

/** The saved layout's name for a kit. */
export const spareLayoutName = (kit: SpareKit): string => `${kit.name} (show computer)`;

function upsert<T extends { name: string }>(list: readonly T[], item: T, limit: number, what: string): { list: T[]; replaced: boolean } {
  const replaced = list.some((other) => other.name.toLowerCase() === item.name.toLowerCase());
  if (!replaced && list.length >= limit) throw new Error(`Remove a saved ${what} first: up to ${limit} can be saved.`);
  return { list: [...list.filter((other) => other.name.toLowerCase() !== item.name.toLowerCase()), item], replaced };
}

/** The saved layouts and control setups with the kit's added. Nothing is applied: the live outputs and controls stay as they are. */
export function addSpareKit(kit: SpareKit, layouts: readonly OutputLayout[], setups: readonly ControlSetup[]) {
  const layout = upsert(layouts, { name: spareLayoutName(kit), config: structuredClone(kit.outputs) }, LAYOUT_LIMIT, "output layout");
  const controls = upsert(setups, structuredClone(kit.controls), CONTROL_SETUP_LIMIT, "control setup");
  return { layouts: layout.list, setups: controls.list, replaced: [...(layout.replaced ? ["layout"] : []), ...(controls.replaced ? ["control setup"] : [])] };
}

/** Sent on the window after a kit adds saved layouts and control setups, so open lists read them again. */
export const SAVED_SETUPS_EVENT = "vltn:saved-setups-changed";

const cell = (text: string) => text.replaceAll("|", "\\|").replace(/\s+/g, " ");

/** A worksheet to print or keep beside the kit, for mapping each device on the spare by hand and for the cutover. */
export function spareWorksheet(kit: SpareKit): string {
  const { outputs, midi, controls } = kit;
  const bus = (name: (typeof BUS_NAMES)[number]) => {
    const [left, right] = outputs.buses[name].channels;
    return `${BUS_LABELS[name]} ${left + 1}-${right + 1}`;
  };
  const rows: [string, string][] = [
    [`Main audio (${BUS_NAMES.filter((name) => name !== "click" || !outputs.clickDevice).map(bus).join(", ")})`, outputs.deviceId ? outputs.label || "Unnamed device" : "System default"],
    ...(outputs.clickDevice ? [[`Click audio (${bus("click")})`, outputs.clickDevice.label || "Unnamed device"] as [string, string]] : []),
    ...(midi.output ? [["MIDI output", midi.output.name + (midi.output.transport === "bluetooth" ? " (Bluetooth)" : "")] as [string, string]] : []),
    ...(midi.input ? [["MIDI input", midi.input.name + (midi.input.transport === "bluetooth" ? " (Bluetooth)" : "")] as [string, string]] : []),
  ];
  const { bindings, macros, songTriggers, timecode } = controls.settings;
  return [
    `# Spare computer worksheet: ${kit.name}`,
    "",
    `Made on ${kit.created.slice(0, 10)}.`,
    "",
    "## Devices to map",
    "",
    "| Role | On the show computer | On the spare |",
    "| --- | --- | --- |",
    ...rows.map(([role, show]) => `| ${cell(role)} | ${cell(show)} |  |`),
    "",
    "## In this kit",
    "",
    `- Output layout "${spareLayoutName(kit)}": saved on the spare when you import the kit, not applied.`,
    `- Control setup "${controls.name}": ${bindings.length} bindings, ${macros.length} macros, song triggers ${songTriggers.listen ? "on" : "off"}, timecode ${timecode.enabled ? `on at ${timecode.fps} fps` : "off"}. Saved, not applied.`,
    `- Pedal: ${midi.pedal || "none chosen"}.`,
    "",
    "## Not in this kit",
    "",
    "- The songs and the set. Export the set from Playlists and copy that backup with this kit.",
    "- Send cues. It stays off on the spare until you turn it on.",
    "- Audio and MIDI permissions, Bluetooth pairing and remote-control pairing. Set them up on the spare.",
    "",
    "## Cutover",
    "",
    "1. On the spare, restore the set backup and import this kit. Apply the layout and the control setup, choosing a replacement for any device that is not found.",
    "2. Run a line check on the spare with the PA muted.",
    "3. Stop the show computer sending: press Disarm there or unplug its MIDI. Two computers must never drive the rig at once.",
    "4. Turn on Send cues on the spare and play the first song through once.",
    "",
  ].join("\n");
}
