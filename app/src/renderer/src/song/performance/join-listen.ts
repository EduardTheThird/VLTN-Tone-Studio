import { editorAudioContext } from "../audio/editor-output";
import { loadSongForExport, type ExportSong } from "../library";
import type { PcmAudio } from "../types";
import { mixDown, routeTracks } from "./emergency-tracks";
import { listenPlan, type JoinPreview, type ListenPlan } from "./join-preview";
import { equalPowerCurve, playRange } from "./transition";

// Listening to a join before the show (spec 228): the end of one saved song and the start of the next, mixed on Main as the audience
// hears them and played on the Main output with the join's crossfade, count-in silence and shortened setup. It never opens a MIDI port,
// so nothing reaches the pedals. The songs play as with the cues off: pedal drums are their fallback, as in the emergency tracks.

/** A saved song's playable length in seconds of playback, after its trims and speed. */
export function playableSeconds(song: ExportSong): number {
  const all = Object.values(song.stems);
  if (!all.length) return 0;
  const rate = song.rate > 0 ? song.rate : 1;
  const frames = Math.max(...all.map((audio) => audio.channels[0]?.length ?? 0));
  const range = playRange((frames / all[0].sampleRate) * rate, song.shape);
  return (range.end - range.start) / rate;
}

/**
 * The last or first `seconds` of a saved song as one stereo mix of its Main tracks, with its fades where the excerpt reaches them.
 * Only that part is mixed, so a listen holds a few seconds of each song, not the whole song.
 */
export function joinExcerpt(song: ExportSong, edge: "start" | "end", seconds: number): PcmAudio {
  const all = Object.values(song.stems);
  if (!all.length) throw new Error(`"${song.title}" has no audio.`);
  const rate = song.rate > 0 ? song.rate : 1;
  const frames = Math.max(...all.map((audio) => audio.channels[0]?.length ?? 0));
  const range = playRange((frames / all[0].sampleRate) * rate, song.shape);
  const span = Math.max(0, seconds) * rate;
  const trimStart = edge === "end" ? Math.max(range.start, range.end - span) : range.start;
  const trimEnd = edge === "start" ? Math.min(range.end, range.start + span) : range.end;
  const { kept } = routeTracks(song.routes);
  return mixDown({
    stems: song.stems,
    keys: kept,
    gains: song.gains,
    pans: song.pans,
    rate,
    trimStart,
    trimEnd,
    fadeIn: trimStart === range.start ? (song.shape.fadeIn ?? 0) : 0,
    fadeOut: trimEnd === range.end ? (song.shape.fadeOut ?? 0) : 0,
    gain: song.gain,
  }).audio;
}

export interface JoinListen {
  plan: ListenPlan;
  /** Stops the listen and frees its audio. Safe to call more than once. */
  stop: () => void;
  /** Settles when the listen has played to its end or was stopped */
  ended: Promise<void>;
}

export interface ListenOptions {
  load?: (id: string) => Promise<ExportSong>;
  context?: () => AudioContext;
  signal?: AbortSignal;
}

function bufferOf(context: AudioContext, audio: PcmAudio): AudioBuffer {
  const buffer = context.createBuffer(2, Math.max(1, audio.channels[0].length), audio.sampleRate);
  buffer.copyToChannel(audio.channels[0] as Float32Array<ArrayBuffer>, 0);
  buffer.copyToChannel((audio.channels[1] ?? audio.channels[0]) as Float32Array<ArrayBuffer>, 1);
  return buffer;
}

/** Plays the join between the saved songs `outgoingId` and `incomingId`. Null when the listen was stopped while the songs loaded. */
export async function listenToJoin(join: JoinPreview, outgoingId: string, incomingId: string, options: ListenOptions = {}): Promise<JoinListen | null> {
  const load = options.load ?? loadSongForExport;
  const outgoing = await load(outgoingId);
  if (options.signal?.aborted) return null;
  const incoming = await load(incomingId);
  if (options.signal?.aborted) return null;
  const plan = listenPlan(join, playableSeconds(outgoing), playableSeconds(incoming));
  if (!plan) throw new Error("This join only happens when you skip, so there is nothing to listen to.");
  const tail = joinExcerpt(outgoing, "end", plan.outgoing.length);
  const head = joinExcerpt(incoming, "start", plan.incoming.length);
  const context = (options.context ?? editorAudioContext)();
  let finish: () => void = () => {};
  const ended = new Promise<void>((resolve) => (finish = resolve));
  let stopped = false;
  const stop = () => {
    if (stopped) return;
    stopped = true;
    void context.close().catch(() => {});
    finish();
  };
  options.signal?.addEventListener("abort", stop, { once: true });
  const t0 = context.currentTime + 0.1;
  const play = (audio: PcmAudio, at: number, fade: { direction: "in" | "out"; length: number } | null) => {
    const source = context.createBufferSource();
    source.buffer = bufferOf(context, audio);
    const gain = context.createGain();
    if (fade && fade.length > 0) {
      const length = audio.channels[0].length / audio.sampleRate;
      gain.gain.setValueCurveAtTime(equalPowerCurve(fade.direction), fade.direction === "out" ? at + length - fade.length : at, fade.length);
    }
    source.connect(gain).connect(context.destination);
    source.start(at);
    return source;
  };
  const first = play(tail, t0 + plan.outgoing.at, plan.outgoing.fadeOut ? { direction: "out", length: plan.outgoing.fadeOut } : null);
  const second = play(head, t0 + plan.incoming.at, plan.incoming.fadeIn ? { direction: "in", length: plan.incoming.fadeIn } : null);
  // The listen ends with whichever excerpt ends last.
  const endOf = (at: number, audio: PcmAudio) => at + audio.channels[0].length / audio.sampleRate;
  (endOf(plan.incoming.at, head) >= endOf(plan.outgoing.at, tail) ? second : first).onended = stop;
  return { plan, stop, ended };
}
