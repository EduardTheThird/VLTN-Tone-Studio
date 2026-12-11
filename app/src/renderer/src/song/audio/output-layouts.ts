import { BUS_NAMES, type OutputConfig, type OutputDevice } from "./outputs";

export interface OutputLayout { name: string; config: OutputConfig }
const key = "setlist-midi.output-layouts.v1";

/** A layout file for moving one layout to another computer. Devices are found there by ID, or by a name only one device has. */
export const LAYOUT_FILE_FORMAT = "setlist-midi-output-layout-v1";
export const LAYOUT_FILE_LIMIT = 64 * 1024;
export const LAYOUT_LIMIT = 30;

export function matchingOutput(saved: OutputDevice, devices: readonly OutputDevice[]): OutputDevice | null {
  if (!saved.deviceId) return { deviceId: "", label: "" };
  const exact = devices.find(({ deviceId }) => deviceId === saved.deviceId);
  if (exact) return exact;
  const named = devices.filter(({ label }) => !!saved.label && label === saved.label);
  return named.length === 1 ? named[0] : null;
}

function isDevice(raw: unknown): raw is OutputDevice {
  return !!raw && typeof raw === "object" && typeof (raw as OutputDevice).deviceId === "string" && typeof (raw as OutputDevice).label === "string";
}

function validLayout(raw: unknown): raw is OutputLayout {
  const layout = raw as OutputLayout | null;
  if (!layout || typeof layout.name !== "string" || !layout.name.trim() || layout.name.length > 64) return false;
  const config = layout.config;
  if (!isDevice(config)) return false;
  if (config.clickDevice !== null && !isDevice(config.clickDevice)) return false;
  return BUS_NAMES.every((name) => {
    const bus = config.buses?.[name];
    return bus && Array.isArray(bus.channels) && bus.channels.length === 2 && Number.isInteger(bus.channels[0])
      && bus.channels[0] >= 0 && bus.channels[0] <= 62 && bus.channels[1] === bus.channels[0] + 1
      && Number.isFinite(bus.gain) && bus.gain >= 0 && bus.gain <= 2;
  });
}

/** The file contents for one saved layout. */
export function layoutFile(layout: OutputLayout): string {
  return JSON.stringify({ format: LAYOUT_FILE_FORMAT, name: layout.name, config: layout.config }, null, 2);
}

/** A layout read from a file, checked like a saved one. */
export function parseLayoutFile(raw: unknown): OutputLayout {
  const { format, name, config } = (raw ?? {}) as { format?: unknown; name?: unknown; config?: unknown };
  if (format !== LAYOUT_FILE_FORMAT) throw new Error("Choose an output layout file exported from Saved output layouts.");
  const layout = { name: typeof name === "string" ? name.trim() : name, config };
  if (!validLayout(layout)) throw new Error("The output layout file has invalid devices, channels or gains.");
  return structuredClone(layout);
}

export function readLayouts(): OutputLayout[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(key) ?? "[]");
    return Array.isArray(stored) ? stored.filter(validLayout).slice(0, LAYOUT_LIMIT) : [];
  } catch { return []; }
}

export function writeLayouts(layouts: OutputLayout[]): void {
  localStorage.setItem(key, JSON.stringify(layouts));
}
