import { BUS_NAMES, type Bus, type BusName, type OutputConfig, type OutputDevice } from "./outputs";

/*
 * Mixers with a USB audio interface (pure). A known mixer is recognised by the name the system gives its USB device, so the app can
 * offer the routing that suits it in one tap: backing tracks on one USB return, the click on the other, and a setup sheet that says
 * what to do on the desk. The same profile names the mixer's USB inputs for meters and show recording.
 *
 * Mackie Onyx8 (manual, front and rear panel items 38 and 39, and technical specifications): USB 2.0, eight inputs to the computer and
 * two stereo returns, USB 1/2 and USB 3/4, at 24-bit 44.1, 48 or 96 kHz. A return plays through a channel strip whose USB switch is
 * engaged in place of that strip's own input; there is no dedicated USB return. One post-fader Aux/Mon send per channel feeds the
 * monitor outputs. The mixer has no MIDI. On macOS it runs on the class-compliant driver. Its Bluetooth input appears as a separate
 * two-channel output named "Onyx"; that is a way to stream into the mixer, not the USB interface, so it is never matched.
 */

export interface MixerInput {
  /** Zero-based channel of the USB input stream */
  channel: number;
  label: string;
}

export interface MixerProfile {
  id: string;
  name: string;
  /** Matches the system's name for the USB audio device */
  label: RegExp;
  /** The name of the mixer's Bluetooth input when it shows up as an output, which must never be chosen for the set */
  bluetoothLabel?: RegExp;
  /** Output channels the USB device must offer for the preset to apply */
  outputs: number;
  inputs: MixerInput[];
  /** The bus pairs the preset sets; buses not named stay on Main's pair */
  buses: Partial<Record<BusName, [number, number]>>;
  /** What each return pair is called on the desk */
  returnNames: Record<number, string>;
  /** Steps on the desk, in order, for the setup sheet */
  sheet: string[];
}

export const MIXER_PROFILES: readonly MixerProfile[] = [
  {
    id: "mackie-onyx8",
    name: "Mackie Onyx8",
    label: /\bonyx\s*8\b/i,
    bluetoothLabel: /^onyx$/i,
    outputs: 4,
    inputs: [
      { channel: 0, label: "Ch 1" },
      { channel: 1, label: "Ch 2" },
      { channel: 2, label: "Ch 3" },
      { channel: 3, label: "Ch 4" },
      { channel: 4, label: "Ch 5" },
      { channel: 5, label: "Ch 6" },
      { channel: 6, label: "Ch 7/8 L" },
      { channel: 7, label: "Ch 7/8 R" },
    ],
    buses: { main: [0, 1], click: [2, 3] },
    returnNames: { 0: "USB 1/2", 2: "USB 3/4" },
    sheet: [
      "Connect the Onyx8 to the Mac by USB and choose it as the Main device in Audio outputs.",
      "Engage the USB 1/2 switch on the strip that should carry the backing tracks. Pan it hard left and right as a pair, and assign it to the main mix.",
      "Engage the USB 3/4 switch on another strip for the click. Turn its fader up but leave its main L-R assign off, so the click never reaches the PA.",
      "Raise the Aux/Mon send on the click strip and on the backing strip for your in-ear or headphone mix. The send is post-fader on this mixer.",
      "Leave the Main USB send switch off unless you want to record the main mix on USB 1/2 instead of channels 1 and 2.",
      "Don't choose the output named \"Onyx\": that is the mixer's Bluetooth input, not its USB interface.",
    ],
  },
];

/** The profile that names this device, or null. A device with too few outputs for the profile (its Bluetooth input) never matches. */
export function mixerProfileFor(label: string, outputChannels?: number): MixerProfile | null {
  const profile = MIXER_PROFILES.find((candidate) => candidate.label.test(label));
  if (!profile) return null;
  if (outputChannels !== undefined && outputChannels < profile.outputs) return null;
  return profile;
}

/** The first listed device that is a known mixer, with its profile. */
export function findMixer<T extends OutputDevice>(devices: readonly T[]): { device: T; profile: MixerProfile } | null {
  for (const device of devices) {
    if (!device.deviceId || device.deviceId === "default" || device.deviceId === "communications") continue;
    const profile = mixerProfileFor(device.label);
    if (profile) return { device, profile };
  }
  return null;
}

/** The output configuration with `device` as Main and the profile's bus pairs. Gains are kept; a separate click device is dropped. */
export function applyMixerPreset(config: OutputConfig, device: OutputDevice, profile: MixerProfile): OutputConfig {
  const main = profile.buses.main ?? [0, 1];
  const buses = Object.fromEntries(
    BUS_NAMES.map((name): [BusName, Bus] => [name, { ...config.buses[name], channels: [...(profile.buses[name] ?? main)] as [number, number] }]),
  ) as Record<BusName, Bus>;
  return { ...config, deviceId: device.deviceId, label: device.label, clickDevice: null, buses };
}

/** Whether the configuration already is the profile's preset on that device. */
export function usesMixerPreset(config: OutputConfig, device: OutputDevice, profile: MixerProfile): boolean {
  if (config.clickDevice || (config.deviceId !== device.deviceId && config.label !== device.label)) return false;
  const main = profile.buses.main ?? [0, 1];
  return BUS_NAMES.every((name) => {
    const want = profile.buses[name] ?? main;
    return config.buses[name].channels[0] === want[0] && config.buses[name].channels[1] === want[1];
  });
}

export interface MixerIssue {
  code: "mixer-not-main" | "mixer-missing" | "mixer-click-shared" | "mixer-bluetooth-main" | "mixer-channels";
  level: "error" | "warning" | "advice";
  text: string;
}

/**
 * What is wrong with the routing for a show on a known mixer. `devices` are the outputs listed now, `outputChannels` the channel count
 * the main device opened with (when known), and `usesClick` whether any song in the set plays a click or count-in.
 */
export function mixerRouteIssues({
  devices,
  config,
  outputChannels,
  usesClick,
}: {
  devices: readonly OutputDevice[];
  config: OutputConfig;
  outputChannels?: number;
  usesClick: boolean;
}): MixerIssue[] {
  const issues: MixerIssue[] = [];
  const savedProfile = config.label ? mixerProfileFor(config.label) : null;
  const bluetoothMain = !!config.label && MIXER_PROFILES.some((profile) => profile.bluetoothLabel?.test(config.label.trim()));
  if (bluetoothMain)
    issues.push({ code: "mixer-bluetooth-main", level: "error", text: `Main is "${config.label}", the mixer's Bluetooth input. Choose the USB device instead.` });
  const listed = findMixer(devices);
  if (savedProfile) {
    const present = devices.some((device) => device.deviceId === config.deviceId || device.label === config.label);
    if (!present) {
      issues.push({ code: "mixer-missing", level: "error", text: `${savedProfile.name} is not connected. Plug in its USB cable, or the set plays on the system default.` });
      return issues;
    }
    if (outputChannels !== undefined && outputChannels < savedProfile.outputs)
      issues.push({
        code: "mixer-channels",
        level: "error",
        text: `${savedProfile.name} opened with ${outputChannels} outputs instead of ${savedProfile.outputs}. Reconnect it, then check it in Audio MIDI Setup.`,
      });
    const clickPair = config.buses.click.channels[0];
    if (usesClick && !config.clickDevice && clickPair === config.buses.main.channels[0])
      issues.push({
        code: "mixer-click-shared",
        level: "warning",
        text: `The click plays on ${savedProfile.returnNames[clickPair] ?? "the backing outputs"} with the backing tracks. Use the ${savedProfile.name} setup to put it on ${savedProfile.returnNames[savedProfile.buses.click?.[0] ?? 2]}.`,
      });
  } else if (listed && !bluetoothMain) {
    issues.push({
      code: "mixer-not-main",
      level: "advice",
      text: `${listed.profile.name} is connected but Main is ${config.label || "the system default"}. Use the ${listed.profile.name} setup to route the set through it.`,
    });
  }
  return issues;
}
