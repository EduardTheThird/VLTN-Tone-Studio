import { BUS_NAMES, type OutputConfig, type OutputDevice } from "./outputs";

export interface OutputLayout { name: string; config: OutputConfig }
const key = "setlist-midi.output-layouts.v1";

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

export function readLayouts(): OutputLayout[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(key) ?? "[]");
    return Array.isArray(stored) ? stored.filter(validLayout).slice(0, 30) : [];
  } catch { return []; }
}

export function writeLayouts(layouts: OutputLayout[]): void {
  localStorage.setItem(key, JSON.stringify(layouts));
}
