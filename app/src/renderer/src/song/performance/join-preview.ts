import { clampCrossfade, HANDOVER_LEAD_S } from "./transition";
import type { EndBehaviour } from "./song-shape";

// How two songs of a playlist join (spec 228), worked out from their saved settings the way the session decides it at the join, so the set
// editor can show it before the show: the end of one song and the start of the next on one clock, which song owns the MIDI cues, the clock,
// the drums and each pedal preset at each moment, and why a join has to stop. Pure: it sends nothing and plays nothing.

/** A program change a song sends, by MIDI channel 1 to 16. `program` is the byte sent, 0 to 127. */
export interface JoinPreset {
  channel: number;
  program: number;
}

/** What the join needs to know about one playlist entry. Built from the saved song by the playlist check. */
export interface JoinSide {
  /** The entry's number in the playlist, from 1 */
  entry: number;
  title: string;
  /** The tempo it plays at, with its speed applied */
  bpm: number;
  beatsPerBar: number;
  countInBars: number;
  /** How long it plays, in seconds of playback (trims and speed applied) */
  seconds: number;
  /** What it does at its end: the entry's override when it has one, the song's own otherwise */
  endBehaviour: EndBehaviour;
  /** The entry is set to wait for Play */
  waitsForPlay: boolean;
  /** It plays RC-10R drums with automatic rhythm cues when the cues are armed */
  rhythmCues: boolean;
  /** Its saved RC-10R rhythm follows the song, so it sets the pedal up before it starts */
  savedRhythm: boolean;
  /** Its Before song commands from a fresh start, or null when it has none to send */
  preparation: { groups: number; waitMs: number } | null;
  /** What its drums play with the cues armed; null when it has no drums part */
  drums: "pedal" | "original" | "generated" | "both" | null;
  /** It sends MIDI clock or timecode */
  clock: boolean;
  /** The last preset on each channel it recalls before its first audio (Before song or a cue at its start) */
  opening: JoinPreset[];
  /** The last preset on each channel it has recalled by its end */
  closing: JoinPreset[];
}

export type JoinKind = "gapless" | "crossfade" | "countIn" | "stopped" | "waits" | "ends" | "loops" | "unchecked";

/** A stretch of the join on one clock, in seconds from the end of the outgoing song. Negative is before that end. */
export interface JoinSpan {
  part: "outgoing" | "fade" | "setup" | "countIn" | "incoming" | "play";
  label: string;
  start: number;
  end: number;
}

export interface JoinOwner {
  what: string;
  text: string;
}

export interface JoinPreview {
  /** The entries joined, from 1 */
  from: number;
  to: number;
  kind: JoinKind;
  summary: string;
  /** Why the join stops instead of playing on one clock. Empty for a join on one clock. */
  reasons: string[];
  /** The last two bars of the outgoing song and the first two of the incoming one, with what happens between them */
  spans: JoinSpan[];
  /** True when the incoming song's spans are counted from a press of Play, not from the outgoing song's end */
  afterPlay: boolean;
  owners: JoinOwner[];
  warnings: string[];
}

export interface JoinOptions {
  /** The crossfade setting in seconds */
  crossfade: number;
  /** Whether the cues are armed (Send cues on, output connected). Unarmed, nothing is sent and no preparation runs. */
  armed: boolean;
}

const DRUM_LABELS: Record<NonNullable<JoinSide["drums"]>, string> = {
  pedal: "RC-10R pedal drums",
  original: "the original drums",
  generated: "the generated drums",
  both: "the original and generated drums",
};

const round = (seconds: number) => Math.round(seconds * 10) / 10;
const secondsText = (seconds: number) => `${round(seconds)} s`;
/** The length of `bars` bars of a side, in seconds of playback */
const barsSeconds = (side: JoinSide, bars: number) => (side.bpm > 0 ? (bars * side.beatsPerBar * 60) / side.bpm : 0);
const presetText = (preset: JoinPreset) => `PC ${preset.program}`;
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Why the session would not chain the incoming song onto the outgoing one's clock. Mirrors SessionPlaylist.planNext and startChain. */
function stopReasons(a: JoinSide, b: JoinSide, options: JoinOptions, fade: number): string[] {
  const reasons: string[] = [];
  if (options.armed && a.rhythmCues) reasons.push(`${a.title} plays RC-10R drums, and the pedal cannot change memory while its ending plays.`);
  if (b.savedRhythm) reasons.push(`${b.title} sets up its RC-10R drums before it starts.`);
  if (options.armed && b.preparation)
    reasons.push(`${b.title} sends ${plural(b.preparation.groups, "Before song command", "Before song commands")} before it starts.`);
  if (fade + HANDOVER_LEAD_S > a.seconds) reasons.push(`The ${secondsText(fade)} crossfade is longer than ${a.title} itself.`);
  return reasons;
}

/** The preset each channel ends on and starts on, joined by channel, in channel order */
function presetChanges(a: JoinSide, b: JoinSide): { channel: number; from: JoinPreset | null; to: JoinPreset }[] {
  const closing = new Map(a.closing.map((preset) => [preset.channel, preset]));
  return [...b.opening]
    .sort((x, y) => x.channel - y.channel)
    .map((to) => ({ channel: to.channel, from: closing.get(to.channel) ?? null, to }));
}

/** How entry `a` joins entry `b`. Either side missing means the song has errors and cannot be planned. */
export function planJoin(a: JoinSide | undefined, b: JoinSide | undefined, options: JoinOptions, entries?: { from: number; to: number }): JoinPreview {
  const from = a?.entry ?? entries?.from ?? 0;
  const to = b?.entry ?? entries?.to ?? from + 1;
  if (!a || !b)
    return {
      from,
      to,
      kind: "unchecked",
      summary: `Fix the errors of entry ${a ? to : from} to see this join.`,
      reasons: [],
      spans: [],
      afterPlay: false,
      owners: [],
      warnings: [],
    };
  const countIn = barsSeconds(b, b.countInBars);
  // A count-in needs the silence before the audio, so it turns the crossfade off, as in planTransition.
  const fade = b.countInBars > 0 ? 0 : clampCrossfade(options.crossfade);
  const outgoingWindow = Math.min(a.seconds, Math.max(barsSeconds(a, 2), fade));
  const incomingBars = Math.min(b.seconds, barsSeconds(b, 2));
  const spans: JoinSpan[] = [{ part: "outgoing", label: `Last two bars of ${a.title}`, start: -outgoingWindow, end: 0 }];
  const warnings: string[] = [];
  const owners: JoinOwner[] = [];
  let kind: JoinKind;
  let summary: string;
  let reasons: string[] = [];
  let afterPlay = false;
  let incomingAt = 0;
  // The session hands the MIDI port over HANDOVER_LEAD_S before a chained song starts, and at the end of a song that does not chain.
  let handover = 0;
  const setupAndCountIn = (at: number) => {
    const setup = options.armed && b.preparation ? b.preparation.waitMs / 1000 : 0;
    if (setup > 0) spans.push({ part: "setup", label: `Pedal setup for ${b.title}`, start: at, end: at + setup });
    if (countIn > 0) spans.push({ part: "countIn", label: `Count-in, ${plural(b.countInBars, "bar", "bars")}`, start: at + setup, end: at + setup + countIn });
    return at + setup + countIn;
  };
  if (a.endBehaviour === "loop") {
    kind = "loops";
    summary = `${a.title} loops until you move on, so this join only happens when you skip to ${b.title}.`;
  } else if (a.endBehaviour === "stop") {
    kind = "ends";
    afterPlay = true;
    summary = `${a.title} stops the playlist. ${b.title} waits for you to press Play.`;
  } else if (b.waitsForPlay) {
    kind = "waits";
    afterPlay = true;
    summary = `${a.title} plays to its end, then ${b.title} waits for you to press Play.`;
  } else if ((reasons = stopReasons(a, b, options, fade)).length) {
    kind = "stopped";
    incomingAt = setupAndCountIn(0);
    const setup = options.armed && b.preparation ? b.preparation.waitMs / 1000 : 0;
    summary =
      `${a.title} plays to its end, then ${b.title} starts` +
      (setup > 0 ? ` after ${secondsText(setup)} of pedal setup` : "") +
      (countIn > 0 ? `${setup > 0 ? " and" : " after"} its count-in.` : ".");
  } else if (countIn > 0) {
    kind = "countIn";
    incomingAt = countIn;
    spans.push({ part: "countIn", label: `Count-in, ${plural(b.countInBars, "bar", "bars")}`, start: 0, end: countIn });
    summary = `${b.title}'s count-in starts the moment ${a.title} ends.`;
    handover = -HANDOVER_LEAD_S;
    if (options.crossfade > 0) warnings.push(`${b.title} has a count-in, so it does not crossfade.`);
  } else if (fade > 0) {
    kind = "crossfade";
    incomingAt = -fade;
    spans.push({ part: "fade", label: `Crossfade, ${secondsText(fade)}`, start: -fade, end: 0 });
    summary = `${b.title} fades in over the last ${secondsText(fade)} of ${a.title}.`;
    handover = -fade - HANDOVER_LEAD_S;
  } else {
    kind = "gapless";
    summary = `${b.title} starts the moment ${a.title} ends, with no gap.`;
    handover = -HANDOVER_LEAD_S;
  }
  if (kind === "waits" || kind === "ends") {
    spans.push({ part: "play", label: "Waits for Play", start: 0, end: 0 });
    incomingAt = setupAndCountIn(0);
  }
  if (kind !== "loops") spans.push({ part: "incoming", label: `First two bars of ${b.title}`, start: incomingAt, end: incomingAt + incomingBars });
  const chained = kind === "gapless" || kind === "crossfade" || kind === "countIn";
  const at = (seconds: number) => (seconds === 0 ? `at the end of ${a.title}` : `${secondsText(Math.abs(seconds))} before ${a.title} ends`);
  if (kind === "loops") return { from, to, kind, summary, reasons, spans, afterPlay, owners, warnings };
  if (!options.armed) owners.push({ what: "MIDI cues", text: "The cues are off, so neither song sends MIDI." });
  else {
    owners.push({
      what: "MIDI cues",
      text: chained
        ? `${a.title}'s cues until the hand-over ${at(handover)}, when its end and stop triggers go out, then ${b.title}'s.`
        : `${a.title}'s cues until it ends, then ${b.title}'s${afterPlay ? " once you press Play" : ""}.`,
    });
    if (a.clock || b.clock)
      owners.push({
        what: "Clock",
        text: `${a.clock ? `${a.title}'s clock runs until ${chained ? `the hand-over ${at(handover)}` : "it ends"}` : `${a.title} sends no clock`}; ${
          b.clock ? `${b.title}'s starts with it` : `${b.title} sends none`
        }.`,
      });
  }
  if (a.drums || b.drums) {
    const plays = (side: JoinSide) => (side.drums ? DRUM_LABELS[!options.armed && side.drums === "pedal" ? "generated" : side.drums] : "no drums part");
    owners.push({ what: "Drums", text: `${a.title} plays ${plays(a)}; ${b.title} plays ${plays(b)}.` });
  }
  if (options.armed) {
    for (const change of presetChanges(a, b)) {
      const what = `Channel ${change.channel} preset`;
      if (change.from && change.from.program === change.to.program) {
        owners.push({ what, text: `Stays on ${presetText(change.to)}.` });
        continue;
      }
      const when = chained ? `as ${b.title} starts` : `once ${a.title} has ended`;
      owners.push({ what, text: `${change.from ? `${presetText(change.from)} for ${a.title}, then ` : ""}${presetText(change.to)} ${when}.` });
      if (!change.from) continue;
      if (kind === "crossfade")
        warnings.push(
          `${b.title} recalls ${presetText(change.to)} on channel ${change.channel} as it starts, while ${a.title} still plays for ${secondsText(fade)} on ${presetText(change.from)}.`,
        );
      else
        warnings.push(
          `${b.title} recalls ${presetText(change.to)} on channel ${change.channel} ${when}. A delay or reverb tail still ringing from ${presetText(change.from)} is cut when the preset changes.`,
        );
    }
  }
  return { from, to, kind, summary, reasons, spans, afterPlay, owners, warnings };
}

/** The joins of a playlist, one between each entry and the next. A side that is undefined is an entry that could not be checked. */
export function planJoins(sides: readonly (JoinSide | undefined)[], options: JoinOptions): JoinPreview[] {
  const joins: JoinPreview[] = [];
  for (let i = 0; i + 1 < sides.length; i++) joins.push(planJoin(sides[i], sides[i + 1], options, { from: i + 1, to: i + 2 }));
  return joins;
}

/** The last preset on each channel among `messages`, in the order they are sent. */
export function lastPresets(messages: readonly (readonly number[])[]): JoinPreset[] {
  const last = new Map<number, number>();
  for (const bytes of messages) if ((bytes[0] & 240) === 192 && bytes.length > 1) last.set((bytes[0] & 15) + 1, bytes[1]);
  return [...last].sort(([x], [y]) => x - y).map(([channel, program]) => ({ channel, program }));
}

/**
 * When to play each song in a listen to the join, in seconds on one clock from the start of the listen. The outgoing song plays from
 * `lead` seconds before its last two bars to its end; the incoming song from its start for its first two bars and `lead` more. Pedal
 * setup longer than `maxSetup` is shortened in the listen, and a wait for Play becomes a short pause.
 */
export interface ListenPlan {
  outgoing: { from: number; at: number; length: number; fadeOut: number };
  incoming: { at: number; length: number; fadeIn: number };
  total: number;
  /** Seconds of setup left out of the listen, 0 when nothing was shortened */
  shortened: number;
}

export function listenPlan(join: JoinPreview, outgoingSeconds: number, incomingSeconds: number, lead = 2, maxSetup = 3, playPause = 1.5): ListenPlan | null {
  const window = join.spans.find((span) => span.part === "outgoing");
  const incoming = join.spans.find((span) => span.part === "incoming");
  if (!window || !incoming) return null;
  const tail = Math.min(outgoingSeconds, -window.start + lead);
  const setup = join.spans.filter((span) => span.part === "setup").reduce((total, span) => total + span.end - span.start, 0);
  const shortened = Math.max(0, setup - maxSetup);
  const pause = join.afterPlay ? playPause : 0;
  const incomingAt = tail + incoming.start - shortened + pause;
  const length = Math.min(incomingSeconds, incoming.end - incoming.start + lead);
  const fade = join.kind === "crossfade" ? -incoming.start : 0;
  return {
    outgoing: { from: outgoingSeconds - tail, at: 0, length: tail, fadeOut: fade },
    incoming: { at: incomingAt, length, fadeIn: fade },
    total: Math.max(tail, incomingAt + length),
    shortened,
  };
}
