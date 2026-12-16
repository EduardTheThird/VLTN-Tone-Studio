import { sanitizeFileName } from "@shared/files-naming";
import { BUS_LABELS, type BusName } from "../audio/outputs";
import { isClickLike } from "../tracks";
import type { PcmAudio } from "../types";
import { clampCrossfade, playRange } from "./transition";

// Emergency tracks (spec 231), as pure functions: which tracks go into a spare player's file, the stereo mixdown with the song's trims,
// fades, volumes and pans, the check that keeps it from clipping, an independent read of the written WAV, and the cue card. The export
// in emergency-export.ts loads each song and calls these; nothing here touches WebAudio or the disk.

/** The loudest sample a file may hold. A mix that goes over it is turned down as a whole, so no sample is clipped. */
export const EMERGENCY_CEILING = 0.98;
/** A file whose loudest sample is below this level (-60 dBFS) is reported as silent. */
export const SILENT_PEAK = 10 ** (-60 / 20);

export interface ExportTrack {
  key: string;
  /** The name shown in the mixer */
  name: string;
  /** The bus the track plays on in the performance mix */
  bus: BusName;
}

export interface LeftOutTrack {
  key: string;
  name: string;
  /** Why the track is not in the file, as words for the cue card */
  reason: string;
}

/**
 * The tracks that go into the file: only those the audience hears on Main. A track on another bus (the click, or an aux send for the
 * in-ears) stays out, and so does a track on Main whose name reads as a click or a guide, since a spare player must never play one.
 */
export function routeTracks(tracks: readonly ExportTrack[]): { kept: string[]; left: LeftOutTrack[] } {
  const kept: string[] = [];
  const left: LeftOutTrack[] = [];
  for (const track of tracks) {
    if (track.bus !== "main") left.push({ key: track.key, name: track.name, reason: `on the ${BUS_LABELS[track.bus]} bus` });
    else if (isClickLike(track.name)) left.push({ key: track.key, name: track.name, reason: "named like a click or guide" });
    else kept.push(track.key);
  }
  return { kept, left };
}

export interface MixInput {
  /** Every track the song plays, already rendered at its speed and pitch. The longest one sets the song's length, as in the player. */
  stems: Readonly<Record<string, PcmAudio>>;
  /** The tracks that go into the file (see routeTracks) */
  keys: readonly string[];
  /** Linear gain per track after mutes and solos (see stemGains). A missing key is silent. */
  gains: Readonly<Record<string, number>>;
  /** Pan per track, -1 to 1. A missing key is centred. */
  pans: Readonly<Record<string, number | undefined>>;
  /** The playback rate the stems were rendered at. Trims are in song seconds, so they are divided by it. */
  rate: number;
  trimStart?: number;
  trimEnd?: number;
  /** Fade lengths in seconds of the file, as the player ramps them */
  fadeIn: number;
  fadeOut: number;
  /** The song's loudness gain, linear */
  gain: number;
}

export interface MixResult {
  audio: PcmAudio;
  /** The loudest sample of the mix before it was fitted under the ceiling */
  peak: number;
}

/** The left and right gains of WebAudio's stereo panner for a mono input, and the cross-feed for a stereo one. */
const panAngle = (x: number) => (x * Math.PI) / 2;

/**
 * The song as one stereo file: each kept track at its gain and pan (with the same law as the player's stereo panner), between the trims,
 * with the song's fades and loudness gain. Throws when the tracks are at different sample rates, since the player could not play them.
 */
export function mixDown(input: MixInput): MixResult {
  const all = Object.values(input.stems);
  if (!all.length) throw new Error("The song has no audio.");
  const sampleRate = all[0].sampleRate;
  if (all.some((audio) => audio.sampleRate !== sampleRate)) throw new Error("The song's tracks are at different sample rates.");
  const rate = input.rate > 0 ? input.rate : 1;
  const frames = Math.max(...all.map((audio) => audio.channels[0]?.length ?? 0));
  const range = playRange((frames / sampleRate) * rate, { trimStart: input.trimStart, trimEnd: input.trimEnd });
  const from = Math.min(frames, Math.round((range.start / rate) * sampleRate));
  const to = Math.min(frames, Math.max(from, Math.round((range.end / rate) * sampleRate)));
  const length = to - from;
  const left = new Float32Array(length);
  const right = new Float32Array(length);
  for (const key of input.keys) {
    const audio = input.stems[key];
    const gain = (input.gains[key] ?? 0) * input.gain;
    if (!audio || !audio.channels.length || gain === 0) continue;
    const pan = Math.max(-1, Math.min(1, input.pans[key] ?? 0));
    const l = audio.channels[0];
    const r = audio.channels[1] ?? null;
    const end = Math.min(to, l.length);
    if (!r) {
      const gl = gain * Math.cos(panAngle((pan + 1) / 2));
      const gr = gain * Math.sin(panAngle((pan + 1) / 2));
      for (let i = from; i < end; i++) {
        left[i - from] += l[i] * gl;
        right[i - from] += l[i] * gr;
      }
      continue;
    }
    // A stereo track: panning left moves the right channel into the left, panning right the left into the right.
    const keep = Math.cos(panAngle(pan <= 0 ? pan + 1 : pan));
    const cross = Math.sin(panAngle(pan <= 0 ? pan + 1 : pan));
    for (let i = from; i < end; i++) {
      const a = l[i];
      const b = r[i];
      if (pan <= 0) {
        left[i - from] += (a + b * keep) * gain;
        right[i - from] += b * cross * gain;
      } else {
        left[i - from] += a * keep * gain;
        right[i - from] += (b + a * cross) * gain;
      }
    }
  }
  applyFades(left, right, sampleRate, clampCrossfade(input.fadeIn), clampCrossfade(input.fadeOut));
  let peak = 0;
  for (let i = 0; i < length; i++) peak = Math.max(peak, Math.abs(left[i]), Math.abs(right[i]));
  return { audio: { sampleRate, channels: [left, right] }, peak };
}

function applyFades(left: Float32Array, right: Float32Array, sampleRate: number, fadeIn: number, fadeOut: number): void {
  const n = left.length;
  const inFrames = Math.min(n, Math.round(fadeIn * sampleRate));
  for (let i = 0; i < inFrames; i++) {
    left[i] *= i / inFrames;
    right[i] *= i / inFrames;
  }
  const outFrames = Math.min(n, Math.round(fadeOut * sampleRate));
  for (let i = 0; i < outFrames; i++) {
    const at = n - outFrames + i;
    const g = 1 - (i + 1) / outFrames;
    left[at] *= g;
    right[at] *= g;
  }
}

/**
 * Turns the whole file down when its loudest sample is over the ceiling, so nothing is clipped when it is written. Returns how far it was
 * turned down in dB (0 when it fits), and changes the samples in place.
 */
export function fitUnderCeiling(audio: PcmAudio, peak: number, ceiling = EMERGENCY_CEILING): number {
  if (!(peak > ceiling)) return 0;
  const scale = ceiling / peak;
  for (const channel of audio.channels) for (let i = 0; i < channel.length; i++) channel[i] *= scale;
  return -20 * Math.log10(scale);
}

export interface ReadWav {
  channels: number;
  sampleRate: number;
  bits: number;
  frames: number;
  /** The loudest sample, 0 to 1 */
  peak: number;
}

/**
 * Reads a PCM WAV file back from its bytes, written without the app's own encoder so that a fault in one is caught by the other. Throws
 * with a sentence when the file is not a 16- or 24-bit PCM WAV.
 */
export function readWav(bytes: Uint8Array): ReadWav {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const text = (at: number) => String.fromCharCode(bytes[at], bytes[at + 1], bytes[at + 2], bytes[at + 3]);
  if (bytes.length < 12 || text(0) !== "RIFF" || text(8) !== "WAVE") throw new Error("The file is not a WAV file.");
  let format: { channels: number; sampleRate: number; bits: number } | null = null;
  let at = 12;
  while (at + 8 <= bytes.length) {
    const id = text(at);
    const size = view.getUint32(at + 4, true);
    const body = at + 8;
    if (id === "fmt ") {
      if (view.getUint16(body, true) !== 1) throw new Error("The WAV file is not plain PCM.");
      format = { channels: view.getUint16(body + 2, true), sampleRate: view.getUint32(body + 4, true), bits: view.getUint16(body + 14, true) };
    } else if (id === "data") {
      if (!format) throw new Error("The WAV file has its audio before its format.");
      if (format.bits !== 16 && format.bits !== 24) throw new Error(`The WAV file is ${format.bits}-bit.`);
      const width = format.bits / 8;
      const end = Math.min(bytes.length, body + size);
      const frames = Math.floor((end - body) / (width * format.channels));
      const full = 2 ** (format.bits - 1);
      let peak = 0;
      for (let p = body; p + width <= body + frames * width * format.channels; p += width) {
        const value = width === 2 ? view.getInt16(p, true) : ((bytes[p] | (bytes[p + 1] << 8) | (bytes[p + 2] << 16)) << 8) >> 8;
        peak = Math.max(peak, Math.abs(value) / full);
      }
      return { ...format, frames, peak };
    }
    at = body + size + (size % 2);
  }
  throw new Error("The WAV file has no audio.");
}

/** Why a written file does not match what was rendered, or null when it does. */
export function checkWritten(bytes: Uint8Array, expected: { frames: number; sampleRate: number }): string | null {
  let read: ReadWav;
  try {
    read = readWav(bytes);
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
  if (read.channels !== 2) return `It has ${read.channels} channels, not 2.`;
  if (read.sampleRate !== expected.sampleRate) return `It is at ${read.sampleRate} Hz, not ${expected.sampleRate} Hz.`;
  if (read.frames !== expected.frames) return "Its length does not match the mix.";
  // A sample at full scale reads as 32767/32768, so anything that close to it counts as clipped.
  if (read.peak >= 0.999) return "It clips.";
  return null;
}

const pad2 = (n: number) => String(n).padStart(2, "0");

/** "01 Insomnia.wav" for each entry, numbered in the running order. A song that is played twice gets two files. */
export function emergencyFileNames(titles: readonly string[]): string[] {
  const width = Math.max(2, String(titles.length).length);
  return titles.map((title, i) => `${String(i + 1).padStart(width, "0")} ${sanitizeFileName(title, "Song")}.wav`);
}

/** "Friday set emergency tracks 2026-12-16 2105": dated, so the folder says which version of the set it holds. */
export function emergencyFolderName(playlistName: string, at: Date): string {
  const date = `${at.getFullYear()}-${pad2(at.getMonth() + 1)}-${pad2(at.getDate())} ${pad2(at.getHours())}${pad2(at.getMinutes())}`;
  return `${sanitizeFileName(playlistName, "Set")} emergency tracks ${date}`;
}

export type DrumsHeard = "original" | "generated" | "both";

const DRUMS_LABEL: Record<DrumsHeard, string> = {
  original: "the song's own drums",
  generated: "the generated drums",
  both: "the song's own and the generated drums",
};

export interface CueEntry {
  file: string;
  title: string;
  seconds: number;
  /** The key, the capo and the pitch shift the file plays at, as one short line (see set-sheet.ts) */
  playing: string;
  /** The sound to select by hand, from the entry's unplugged plan */
  patch?: string;
  /** The drums in the file, and whether the song would have used the pedal's drums */
  drums: { heard: DrumsHeard; insteadOfPedal: boolean } | null;
  left: readonly LeftOutTrack[];
  turnedDownDb: number;
  silent: boolean;
  /** The file number of an earlier entry of the same song */
  sameAs?: string;
}

const minutes = (seconds: number) => {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${pad2(s % 60)}`;
};

/** The cue card that goes in the folder: plain text, so it can be read on the spare player's screen or printed. */
export function cueCard(playlistName: string, at: Date, entries: readonly CueEntry[]): string {
  const made = `${at.getFullYear()}-${pad2(at.getMonth() + 1)}-${pad2(at.getDate())} ${pad2(at.getHours())}:${pad2(at.getMinutes())}`;
  const lines = [
    `${playlistName} · emergency tracks · made ${made}`,
    "For a spare player if the computer fails. For your own use at your own shows only.",
    "Nothing starts by itself. Before you start a file, stop the pedal's drums and the computer's feed to the desk, at the end of a song.",
    "The files have no click, count-in, guide or MIDI. Play your instrument live as usual.",
    "",
  ];
  for (const entry of entries) {
    const facts = [minutes(entry.seconds), entry.playing].filter(Boolean).join(" · ");
    lines.push(`${entry.file.replace(/\.wav$/i, "")}  [${facts}]`);
    lines.push(`   Sound: ${entry.patch ? entry.patch : "choose it by hand"}.`);
    if (entry.drums) lines.push(`   Drums: ${DRUMS_LABEL[entry.drums.heard]}${entry.drums.insteadOfPedal ? ", in place of the pedal's drums" : ""}.`);
    if (entry.left.length) lines.push(`   Left out: ${entry.left.map((track) => `${track.name} (${track.reason})`).join(", ")}.`);
    if (entry.sameAs) lines.push(`   The same song as ${entry.sameAs}.`);
    if (entry.turnedDownDb > 0) lines.push(`   Turned down ${entry.turnedDownDb.toFixed(1)} dB so it does not clip.`);
    if (entry.silent) lines.push("   This file is silent: every track is muted or plays only to the click or aux outputs.");
  }
  return `${lines.join("\n")}\n`;
}
