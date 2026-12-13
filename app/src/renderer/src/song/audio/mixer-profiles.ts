import { BUS_NAMES, type Bus, type BusName, type OutputConfig, type OutputDevice } from "./outputs";

/*
 * Mixers with a USB audio interface (pure). A known mixer is recognised by the name the system gives its USB device, so the app can
 * offer the routing that suits it in one tap: backing tracks on one USB return, the click on the other, and a setup sheet that says
 * what to do on the desk. The same profile names the mixer's USB inputs for meters and show recording.
 *
 * Mackie Onyx8 (Onyx Series manual, items 23, 26, 28, 29, 32 and 52, and technical specifications): USB 2.0, eight inputs to the
 * computer and two stereo returns, USB 1/2 and USB 3/4, at 24-bit 44.1, 48 or 96 kHz. A return plays through the stereo strip whose
 * USB switch is engaged, in place of that strip's own input; there is no dedicated USB return. The Onyx8 has a level knob per strip
 * (item 28) and no per-strip L-R assign switch (item 29 lists those for the Onyx12, 16 and 24 only), so a strip's level knob is the
 * only thing that keeps it out of the main mix. The Aux Mon send is pre-fader (item 23): the level knob and pan do not change it, but
 * the strip's mute does (item 26). So the click strip's level stays fully down, unmuted, with its Mon send up. The Main USB switch
 * (item 52) puts the main mix on USB inputs 7/8. The mixer has no MIDI. On macOS it runs on the class-compliant driver. Its Bluetooth
 * input appears as a separate two-channel output named "Onyx"; that is a way to stream into the mixer, not the USB interface, so it is
 * never matched. None of this is checked on Eduard's desk yet (MIX-H1).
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
      "Lower the PA and your in-ears first. Connect the Onyx8 to the Mac by USB and choose it as the Main device in Audio outputs.",
      "Engage the USB 1/2 switch on the strip that carries it, for the backing tracks. That strip now plays the USB return instead of its own input, so move anything plugged into it to a free strip. Turn its level knob up for the main mix.",
      "Engage the USB 3/4 switch for the click. Turn that strip's level knob fully down and leave it unmuted: the Onyx8 has no L-R assign switch, so the level knob is what keeps the click out of the PA.",
      "Raise the Mon send on the click strip, and on the backing strip if you want it in your ears. The Mon send is pre-fader, so it still carries the click with the level knob down. Muting the strip cuts its Mon send too.",
      "Feed your in-ears from the Mon output. The headphone jack is a separate path, so don't take your in-ears from it.",
      "Run the line check in My rig: hear the click in your ears, then confirm it is absent from both Main outputs, before you raise the PA.",
      "Leave the Main USB send switch off unless you want to record the main mix: engaged, it puts the mix on USB inputs 7/8 in place of strip 7/8.",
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
