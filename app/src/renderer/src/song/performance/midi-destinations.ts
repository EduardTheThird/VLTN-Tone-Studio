/*
 * Named MIDI outputs (spec 229 phase 1, pure). A band can keep effects, a looper and lights on separate interfaces. Each cue names a
 * destination by role, such as `>lights pc 1 5`, and each role is bound to a port on this computer while stopped. A cue with no role goes
 * to the main output, so every song written before roles existed sends exactly what it sent before.
 *
 * The rules that keep one lost device from taking the others with it:
 * - A cue for a role with no connected port is held, never sent to another port.
 * - Each port has its own queue, so a stalled adapter delays only the cues bound to it. Roles that share one port share its queue and
 *   are sent in turn, in time order.
 * - Stored state is keyed by port and channel, so channel 1 on two ports is two pedals.
 * - A cue goes to one destination: "all" is refused, and so is clock to more than one role.
 * - Clearing one role, or panic for one owner, removes only that work.
 *
 * Phase 1 starts with two wired destinations (the main output and one more) and changes nothing that plays yet.
 */
import type { PortChoice } from "./midi-configuration";

export const MAIN_DESTINATION = "main";
/** Destinations besides the main output. Phase 1 allows one, so two in all. */
export const MAX_EXTRA_DESTINATIONS = 1;
const ROLE = /^[a-z][a-z0-9-]{0,23}$/;
const RESERVED = new Set([MAIN_DESTINATION, "all", "every", "everything"]);

export interface MidiDestination {
  /** The name cues use, such as "lights" */
  role: string;
  /** What the performer reads, such as "Lights" */
  label: string;
  /** The port on this computer, or null until it is chosen */
  port: PortChoice | null;
  /** Whether MIDI clock goes to this destination */
  clock: boolean;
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
    });
    if (out.length === MAX_EXTRA_DESTINATIONS) break;
  }
  return out;
}

/**
 * A cue's command split into its role and the command itself. `>lights pc 1 5` goes to lights; `pc 1 5` goes to the main output.
 * Throws with a message a performer can act on when the role can't be one.
 */
export function splitDestination(text: string): { role: string; command: string } {
  const match = /^>\s*(\S+)\s*(.*)$/.exec(text.trim());
  if (!match) return { role: MAIN_DESTINATION, command: text.trim() };
  const role = match[1].toLowerCase();
  if (RESERVED.has(role) && role !== MAIN_DESTINATION) throw new Error("A cue goes to one destination. Write one cue for each.");
  if (!ROLE.test(role)) throw new Error("A destination name starts with a letter and uses only letters, numbers and dashes, such as >lights.");
  if (!match[2]) throw new Error(`Write the command after >${role}, such as >${role} pc 1 5.`);
  return { role, command: match[2] };
}

export type Resolved = { role: string; port: PortChoice } | { role: string; port: null; reason: string };

/** Where a role's cues go. Never another role's port: a missing device's cues are held. */
export function resolveDestination(role: string, main: PortChoice | null, destinations: readonly MidiDestination[]): Resolved {
  if (role === MAIN_DESTINATION) return main ? { role, port: main } : { role, port: null, reason: "No main MIDI output is chosen." };
  const destination = destinations.find((d) => d.role === role);
  if (!destination) return { role, port: null, reason: `No destination is named ${role}. Its cues are held.` };
  if (!destination.port) return { role, port: null, reason: `${destination.label} has no output on this computer. Its cues are held.` };
  return { role, port: destination.port };
}

export interface DestinationProblem {
  tone: "stop" | "note";
  text: string;
}

/** What to fix before arming, and what to know. */
export function destinationProblems(main: PortChoice | null, destinations: readonly MidiDestination[], mainClock = false): DestinationProblem[] {
  const problems: DestinationProblem[] = [];
  const clocked = [...(mainClock ? ["the main output"] : []), ...destinations.filter((d) => d.clock).map((d) => d.label)];
  if (clocked.length > 1) problems.push({ tone: "stop", text: `Clock goes to ${clocked.join(" and ")}. Send it to one destination, or the tempo doubles where they meet.` });
  for (const d of destinations) {
    if (!d.port) problems.push({ tone: "stop", text: `Choose an output for ${d.label}, or its cues will be held.` });
    else if (main && d.port.id === main.id) problems.push({ tone: "note", text: `${d.label} and the main output share ${d.port.name}. Their messages go out in turn on one link.` });
  }
  const byPort = new Map<string, MidiDestination[]>();
  for (const d of destinations) if (d.port) byPort.set(d.port.id, [...(byPort.get(d.port.id) ?? []), d]);
  for (const shared of byPort.values())
    if (shared.length > 1) problems.push({ tone: "note", text: `${shared.map((d) => d.label).join(" and ")} share ${shared[0].port!.name}. Their messages go out in turn on one link.` });
  return problems;
}

/** The key for remembered state: channel 1 on two ports is two pedals. */
export const endpointChaseKey = (portId: string, channel: number) => `${portId}#${channel}`;

export interface RoutedItem {
  role: string;
  /** Planned time, ms */
  at: number;
  bytes: number[];
  /** Who scheduled it, such as the song or a show action, so panic can clear only its own work */
  owner: string;
}

export interface RoutePlan {
  /** One queue for each port, in time order. Roles sharing a port share its queue. */
  queues: Map<string, RoutedItem[]>;
  /** Cues whose role has no port, with the reason */
  held: { item: RoutedItem; reason: string }[];
}

export function planRoutes(items: readonly RoutedItem[], main: PortChoice | null, destinations: readonly MidiDestination[]): RoutePlan {
  const queues = new Map<string, RoutedItem[]>();
  const held: RoutePlan["held"] = [];
  const order = items.map((item, index) => ({ item, index })).sort((a, b) => a.item.at - b.item.at || a.index - b.index);
  for (const { item } of order) {
    const resolved = resolveDestination(item.role, main, destinations);
    if (!resolved.port) held.push({ item, reason: resolved.reason });
    else queues.set(resolved.port.id, [...(queues.get(resolved.port.id) ?? []), item]);
  }
  return { queues, held };
}

/** Removes one role's pending work and leaves every other role's alone. */
export function clearRole(plan: RoutePlan, role: string): RoutePlan {
  return {
    queues: new Map([...plan.queues].map(([port, items]) => [port, items.filter((item) => item.role !== role)])),
    held: plan.held.filter(({ item }) => item.role !== role),
  };
}

/** Panic for one owner: removes what it scheduled on every route and leaves what others scheduled. */
export function clearOwned(plan: RoutePlan, owner: string): RoutePlan {
  return {
    queues: new Map([...plan.queues].map(([port, items]) => [port, items.filter((item) => item.owner !== owner)])),
    held: plan.held.filter(({ item }) => item.owner !== owner),
  };
}

export interface DeliveryResult {
  role: string;
  at: number;
  /** When it went out, or null when it was dropped as too late */
  sentAt: number | null;
}

/**
 * Plays a plan against ports that may stall, for tests and the bench. Each port sends one message every `perMessageMs`, never before its
 * planned time, and nothing during a stall. A message more than `lateLimitMs` late is dropped, as the scheduler does.
 */
export function simulateDelivery(
  plan: RoutePlan,
  { stalls = {}, perMessageMs = 1, lateLimitMs = 250 }: { stalls?: Record<string, { from: number; to: number }>; perMessageMs?: number; lateLimitMs?: number } = {},
): DeliveryResult[] {
  const results: DeliveryResult[] = [];
  for (const [port, items] of plan.queues) {
    let free = -Infinity;
    const stall = stalls[port];
    for (const item of items) {
      let at = Math.max(item.at, free);
      if (stall && at >= stall.from && at < stall.to) at = stall.to;
      if (at - item.at > lateLimitMs) {
        results.push({ role: item.role, at: item.at, sentAt: null });
        continue;
      }
      results.push({ role: item.role, at: item.at, sentAt: at });
      free = at + perMessageMs;
    }
  }
  return results.sort((a, b) => a.at - b.at);
}
