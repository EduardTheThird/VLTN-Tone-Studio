import { describeBinding, type Binding, type MidiBinding } from "./bindings";
import { actionLabel } from "./actions";

/*
 * Whether a remote binding could be fired by the app's own cues (pure). The app sends pedal cues on each rig pedal's channel, and a
 * pedal or interface that passes messages back to the selected input can make those cues look like a press. The echo filter catches
 * an exact copy that comes straight back, but not a pedal that answers with its own message on the same channel, or one that arrives
 * late. A binding that listens on every channel, or on a channel the app drives, is named here so it can be limited to the
 * controller's own channel before a show.
 */

/** A channel the app sends on, and who listens there: "RC-10R", "tempo". */
export interface DrivenChannel {
  channel: number;
  name: string;
}

export interface BindingRisk {
  code: "binding-any-channel" | "binding-cue-channel" | "binding-clock";
  /** The binding's position in the list, so the settings can mark its row */
  index: number;
  text: string;
}

/** Real-time Start, Continue and Stop: the messages the app's MIDI clock sends at a song's start and end. */
const TRANSPORT = new Set([0xfa, 0xfb, 0xfc]);

/** The driven channels, one entry per channel with every listener named. */
function byChannel(driven: readonly DrivenChannel[]): Map<number, string[]> {
  const channels = new Map<number, string[]>();
  for (const { channel, name } of driven) {
    const names = channels.get(channel) ?? [];
    if (!names.includes(name)) names.push(name);
    channels.set(channel, names);
  }
  return channels;
}

function channelList(channels: Map<number, string[]>): string {
  return [...channels]
    .sort(([a], [b]) => a - b)
    .map(([channel, names]) => `${channel} (${names.join(", ")})`)
    .join(", ");
}

/** What a binding runs, in words: "Play / pause on Any channel · CC 80 64–127 · Momentary". */
function named(binding: MidiBinding): string {
  return `${actionLabel(binding.action, binding.index)} on ${describeBinding(binding)}`;
}

/**
 * The bindings that the app's own output could fire. `driven` lists the channels the app sends cues on; `clock` says whether the app
 * sends MIDI clock, which carries Start and Stop. Key bindings are never at risk.
 */
export function bindingRisks(bindings: readonly Binding[], driven: readonly DrivenChannel[], clock = false): BindingRisk[] {
  const channels = byChannel(driven);
  const risks: BindingRisk[] = [];
  bindings.forEach((binding, index) => {
    if (binding.source !== "midi") return;
    const { channel, status } = binding.match;
    if (TRANSPORT.has(status)) {
      if (clock)
        risks.push({
          code: "binding-clock",
          index,
          text: `${named(binding)} also matches the Start and Stop that the app's MIDI clock sends. If a pedal passes them back, a song can start or stop by itself.`,
        });
      return;
    }
    if (channel === undefined) {
      if (channels.size)
        risks.push({
          code: "binding-any-channel",
          index,
          text: `${named(binding)} listens on every channel, including the channels the app sends cues on: ${channelList(channels)}. Limit it to your controller's channel.`,
        });
      return;
    }
    const names = channels.get(channel);
    if (names)
      risks.push({
        code: "binding-cue-channel",
        index,
        text: `${named(binding)} listens on channel ${channel}, where the app sends ${names.join(", ")} cues. Move your controller to a free channel.`,
      });
  });
  return risks;
}

/** The channels the app drives: every rig pedal, plus the tempo channel when tempo is sent at the start. */
export function drivenChannels(pedals: readonly { profile: { name: string }; channel: number }[], tempo?: { on: boolean; channel: number }): DrivenChannel[] {
  const driven = pedals.map(({ profile, channel }) => ({ channel, name: profile.name }));
  if (tempo?.on) driven.push({ channel: tempo.channel, name: "tempo" });
  return driven;
}

/** The channels from 1 to 16 that no driven pedal uses, for the channel menu's hint. */
export function freeChannels(driven: readonly DrivenChannel[]): number[] {
  const used = new Set(driven.map(({ channel }) => channel));
  return Array.from({ length: 16 }, (_, i) => i + 1).filter((channel) => !used.has(channel));
}
