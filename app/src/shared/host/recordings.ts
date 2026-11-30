// Show and practice recordings from a multichannel input (a USB mixer). The renderer captures the audio and streams it here in
// blocks; the desktop app writes each recording as a WAV file in userData/recordings/<date>/ (main/ipc/recordings.ts), so a whole
// set never has to fit in memory. The browser build has no recordings. Owner: Song screen.

/** How the blocks of one recording are encoded: interleaved little-endian 24-bit PCM. */
export interface RecordingFormat {
  sampleRate: number;
  channels: number;
}

/** What a recording needs to be found again and lined up with its song. Saved next to the WAV as JSON. */
export interface RecordingNotes {
  song?: string;
  /** Song position in seconds of the first recorded sample */
  songPosition?: number;
  /** Names of the recorded channels, in order */
  channelNames?: string[];
  /** Section starts in song seconds, so the take can be found by section */
  sections?: { name: string; start: number }[];
}

export interface RecordingsApi {
  /** Starts a WAV file named after `name` and returns its id. */
  start(name: string, format: RecordingFormat, notes?: RecordingNotes): Promise<string>;
  /** Appends interleaved 24-bit PCM to the recording. */
  append(id: string, bytes: Uint8Array): Promise<void>;
  /** Closes the file and returns its path. */
  finish(id: string): Promise<string>;
  /** Closes and deletes an unfinished recording. */
  cancel(id: string): Promise<void>;
  /** Opens the recordings folder. */
  reveal(): Promise<void>;
}

export const RECORDING_LIMITS = {
  minRate: 8000,
  maxRate: 192000,
  maxChannels: 32,
  /** The largest block one append may carry */
  maxBlockBytes: 8 * 1024 * 1024,
  /** A RIFF file cannot describe more data than this */
  maxDataBytes: 0xffffffff - 36,
  maxNameLength: 120,
} as const;

/** The 44-byte header of a 24-bit PCM WAV file holding `dataBytes` of samples. */
export function wavHeader24(format: RecordingFormat, dataBytes: number): Uint8Array {
  const out = new Uint8Array(44);
  const view = new DataView(out.buffer);
  const ascii = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) out[offset + i] = s.charCodeAt(i);
  };
  const width = 3;
  ascii(0, "RIFF");
  view.setUint32(4, 36 + dataBytes, true);
  ascii(8, "WAVE");
  ascii(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, format.channels, true);
  view.setUint32(24, format.sampleRate, true);
  view.setUint32(28, format.sampleRate * format.channels * width, true);
  view.setUint16(32, format.channels * width, true);
  view.setUint16(34, 24, true);
  ascii(36, "data");
  view.setUint32(40, dataBytes, true);
  return out;
}

/** Channels of float samples (all the same length) as interleaved 24-bit PCM, clipped to [-1, 1]. */
export function interleave24(channels: readonly Float32Array[]): Uint8Array {
  const count = channels.length;
  const frames = count ? channels[0].length : 0;
  const out = new Uint8Array(frames * count * 3);
  const full = 2 ** 23;
  let p = 0;
  for (let i = 0; i < frames; i++)
    for (let c = 0; c < count; c++) {
      const x = Math.max(-1, Math.min(1, channels[c][i]));
      const v = Math.max(-full, Math.min(full - 1, Math.round(x * full)));
      out[p++] = v & 0xff;
      out[p++] = (v >> 8) & 0xff;
      out[p++] = (v >> 16) & 0xff;
    }
  return out;
}

/** A file name from a song title: no path characters, no leading dots, at most the limit. */
export function recordingFileName(name: string): string {
  const clean = name
    .replace(/[\\/:*?"<>|\x00-\x1f]/g, "-")
    .replace(/^[.\s]+/, "")
    .trim()
    .slice(0, RECORDING_LIMITS.maxNameLength);
  return clean || "Recording";
}
