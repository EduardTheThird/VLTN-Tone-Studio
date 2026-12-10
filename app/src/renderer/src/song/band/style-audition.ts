import { editorAudioContext } from "@/song/audio/editor-output";
import type { PcmAudio } from "../types";
import type { BandSettings } from "./arrangement";
import { STYLES, type StyleId } from "./styles";

export interface AuditionStyles {
  drums?: StyleId;
  bass?: StyleId;
}

/** A choice affects only the requested players. The song's manual edits, sounds and source audio are still available. */
export function withAuditionStyles(settings: BandSettings, { drums, bass }: AuditionStyles, sectionId?: string): BandSettings {
  if (sectionId) {
    const currentSection = settings.sections[sectionId] ?? {};
    if (currentSection.locked) return settings;
    return {
      ...settings,
      sections: {
        ...settings.sections,
        [sectionId]: {
          ...currentSection,
          ...(drums ? { drumStyle: drums, drumPattern: "style" as const, drumSwing: STYLES[drums].swingDefault } : {}),
          ...(bass ? { bassStyle: bass } : {}),
        },
      },
    };
  }
  return {
    ...settings,
    parts: { ...settings.parts, ...(drums ? { drums: true } : {}), ...(bass ? { bass: true } : {}) },
    ...(drums ? {
      style: drums, swing: STYLES[drums].swingDefault, drumPattern: "style" as const,
      bassStyle: settings.bassStyle ?? settings.style,
    } : {}),
    ...(bass ? { bassStyle: bass, bassFrom: "style" as const } : {}),
  };
}

/** Offset that keeps a replacement on the same musical position as the playing loop. */
export function loopOffset(started: number, at: number, duration: number): number {
  return Math.max(0, at - started) % duration;
}

/**
 * Where in the loop the listener is now. The context clock runs ahead of the speakers by the output latency (a few ms on a USB
 * interface, up to about 200 ms on Bluetooth), so a tap lines up with the sound the performer heard, not with the one being queued.
 * Null before the first heard sample.
 */
export function heardOffset(started: number, now: number, latency: number, duration: number): number | null {
  const heard = now - Math.max(0, Number.isFinite(latency) ? latency : 0);
  return heard < started ? null : loopOffset(started, heard, duration);
}

function outputLatency(context: AudioContext): number {
  return (context.baseLatency || 0) + (("outputLatency" in context ? context.outputLatency : 0) || 0);
}

export interface StyleLoop {
  replace(audio: PcmAudio, passage: string): void;
  position(passage: string): number | null;
  stop(): void;
}

const SWITCH_FADE = 0.02;

/** One clock for all versions of a passage. Crossfade aligned buffers without resetting the song position. */
export function startStyleLoop(audio: PcmAudio, passage: string): StyleLoop {
  const context = editorAudioContext();
  let active: { node: AudioBufferSourceNode; gain: GainNode; passage: string; started: number; duration: number } | undefined;
  let closed = false;
  const replace = (next: PcmAudio, nextPassage: string) => {
    if (closed) return;
    const buffer = context.createBuffer(next.channels.length, next.channels[0].length, next.sampleRate);
    next.channels.forEach((channel, index) => buffer.copyToChannel(channel as Float32Array<ArrayBuffer>, index));
    const node = context.createBufferSource();
    node.buffer = buffer;
    node.loop = true;
    const gain = context.createGain();
    node.connect(gain);
    gain.connect(context.destination);
    const at = context.currentTime + SWITCH_FADE;
    const started = active?.passage === nextPassage ? active.started : at;
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(1, at + SWITCH_FADE);
    node.start(at, loopOffset(started, at, buffer.duration));
    if (active) {
      const previous = active;
      previous.gain.gain.cancelAndHoldAtTime(at);
      previous.gain.gain.linearRampToValueAtTime(0, at + SWITCH_FADE);
      previous.node.onended = () => {
        previous.node.disconnect();
        previous.gain.disconnect();
      };
      previous.node.stop(at + SWITCH_FADE);
    }
    active = { node, gain, passage: nextPassage, started, duration: buffer.duration };
  };
  const stop = () => {
    if (closed) return;
    closed = true;
    void context.close();
  };
  try {
    replace(audio, passage);
    return {
      replace,
      position(id) {
        if (closed || context.state !== "running" || active?.passage !== id) return null;
        return heardOffset(active.started, context.currentTime, outputLatency(context), active.duration);
      },
      stop,
    };
  } catch (error) {
    stop();
    throw error;
  }
}
