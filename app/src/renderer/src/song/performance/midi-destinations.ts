/*
 * Named MIDI outputs (spec 229). A band can keep effects, a looper and lights on separate interfaces. A cue names its output by role, such
 * as `{midi:>lights pc 1 5}`, and each role is bound to a port on this computer. A cue with no role goes to the main output, so every song
 * written before roles existed sends exactly what it sent before.
 *
 * The rules that keep one lost device from taking the others with it:
 * - Cues for a role with no connected port are held, never sent to another port.
 * - Every named output has its own scheduler, port and remembered state (see session-destinations.ts), so a stalled or unplugged adapter
 *   delays only its own cues.
 * - One port serves one output: a stop clears what still waits in a port, which would take another output's cues with it.
 * - A line of cues goes to one output, and app clock to one, or the tempo doubles where they meet.
 *
 * This module is pure: the names, where they go on this computer and what is wrong with that.
 */
import { rememberedPort, type PortChoice } from "./midi-port";
import type { Cue } from "./chart";

export const MAIN_DESTINATION = "main";
/** Named outputs besides the main one. */
export const MAX_DESTINATIONS = 3;
const ROLE = /^[a-z][a-z0-9-]{0,23}$/;
const RESERVED = new Set([MAIN_DESTINATION, "all", "every", "everything"]);

export interface MidiDestination {
  /** The name cues use, such as "lights" */
  role: string;
  /** What the performer reads, such as "Lights" */
  label: string;
  /** The port on this computer, or null until it is chosen */
  port: PortChoice | null;
  /** Whether MIDI clock goes to this output */
  clock: boolean;
  /** Whether the performer lets cues go to it. Remembered, like Send cues for the main output. */
  send: boolean;
}

/** The stored list, read back with anything unusable left out. */
export function sanitizeDestinations(value: unknown): MidiDestination[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const out: MidiDestination[] = [];
  for (const item of value) {
    const d = item as Partial<MidiDestination> | null;
    if (!d || typeof d.role !== "string" || !ROLE.test(d.role) || RESERVED.has(d.role) || seen.has(d.role)) continue;
    const port = d.port;
    const keptPort = port && typeof port.id === "string" && typeof port.name === "string" && port.transport === "system" ? { id: port.id, name: port.name, transport: port.transport } : null;
    seen.add(d.role);
    out.push({
      role: d.role,
      label: typeof d.label === "string" && d.label.trim() ? d.label.trim().slice(0, 32) : d.role,
      port: keptPort,
      clock: d.clock === true,
      send: d.send === true,
    });
    if (out.length === MAX_DESTINATIONS) break;
  }
  return out;
}

/** The name cues use for an output the performer called `label`: "Stage Lights" is `stage-lights`. Throws when it can't be one. */
export function roleFor(label: string, existing: readonly MidiDestination[]): string {
  const role = label.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^[^a-z]+|-+$/g, "").slice(0, 24).replace(/-+$/, "");
  if (!ROLE.test(role)) throw new Error("Give the output a name that starts with a letter, such as Lights.");
  if (RESERVED.has(role)) throw new Error(`"${label.trim()}" can't be used as a name. Name the device, such as Lights.`);
  if (existing.some((d) => d.role === role)) throw new Error(`An output is already called ${role}.`);
  if (existing.length >= MAX_DESTINATIONS) throw new Error(`Up to ${MAX_DESTINATIONS} outputs can be added.`);
  return role;
}

/**
 * A cue's command split into its role and the command itself. `>lights pc 1 5` goes to lights; `pc 1 5` goes to the main output.
 * Throws with a message a performer can act on when the role can't be one.
 */
export function splitDestination(text: string): { role: string; command: string } {
  const match = /^>\s*(\S+)\s*(.*)$/.exec(text.trim());
  if (!match) return { role: MAIN_DESTINATION, command: text.trim() };
  const role = match[1].toLowerCase();
  if (RESERVED.has(role) && role !== MAIN_DESTINATION) throw new Error("A cue goes to one output. Write one cue for each.");
  if (!ROLE.test(role)) throw new Error("An output name starts with a letter and uses only letters, numbers and dashes, such as >lights.");
  if (!match[2]) throw new Error(`Write the command after >${role}, such as >${role} pc 1 5.`);
  return { role, command: match[2] };
}

/** The song's cues for the main output, and the ones named for another. A lyric or chord on a routed line stays with the main cues. */
export function splitCues(cues: readonly Cue[]): { main: Cue[]; routed: Cue[] } {
  const routed = cues.filter((cue) => cue.role);
  if (!routed.length) return { main: cues as Cue[], routed };
  const main = cues.flatMap((cue) => {
    if (!cue.role) return [cue];
    const { role: _role, tokens: _tokens, source: _source, line: _line, label: _label, ...rest } = cue;
    return cue.text ? [{ ...rest, messages: [] }] : [];
  });
  return { main, routed };
}

interface Port {
  id: string;
  name?: string | null;
  state: string;
}

/** Why a named output can't be sent to now, or its port when it can. */
export type Resolved<T extends Port> = { port: T; reason: "" } | { port: null; reason: string };

/** Where each named output goes on this computer. Never another output's port. */
export function resolveDestinations<T extends Port>(destinations: readonly MidiDestination[], ports: readonly T[], mainPortId: string): Resolved<T>[] {
  const taken = new Map<string, string>(mainPortId ? [[mainPortId, "the main output"]] : []);
  return destinations.map((d) => {
    if (!d.port) return { port: null, reason: "Choose its port." };
    const port = rememberedPort([...ports], d.port);
    if (!port) return { port: null, reason: `${d.port.name || "Its port"} is not connected.` };
    const other = taken.get(port.id);
    if (other) return { port: null, reason: `${port.name || "This port"} is already ${other}. Give it a port of its own.` };
    taken.set(port.id, d.label);
    return { port, reason: "" };
  });
}

/** What a song's routed cues need that this computer doesn't have, one line for each output. */
export function destinationProblems(routed: readonly Cue[], destinations: readonly MidiDestination[]): string[] {
  const counts = new Map<string, number>();
  for (const cue of routed) if (cue.role && cue.messages.length) counts.set(cue.role, (counts.get(cue.role) ?? 0) + 1);
  return [...counts].flatMap(([role, count]) => {
    const cues = `${count} ${count === 1 ? "cue goes" : "cues go"} to >${role}`;
    const d = destinations.find((item) => item.role === role);
    if (!d) return [`${cues}, and no MIDI output has that name here. Add it under More MIDI outputs.`];
    if (!d.port) return [`${cues}, and ${d.label} has no port here. Choose one under More MIDI outputs.`];
    if (!d.send) return [`${cues}, and sending to ${d.label} is off.`];
    return [];
  });
}
