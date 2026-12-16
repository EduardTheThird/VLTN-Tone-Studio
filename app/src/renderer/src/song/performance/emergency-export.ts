import type { LibrarySong, Playlist } from "@shared/song-library";
import { host } from "@/host";
import { loadSongForExport, type ExportSong } from "../library";
import { encodeWav } from "../wav";
import {
  SILENT_PEAK,
  checkWritten,
  cueCard,
  emergencyFileNames,
  emergencyFolderName,
  fitUnderCeiling,
  mixDown,
  routeTracks,
  type CueEntry,
} from "./emergency-tracks";
import { playingNotes } from "./set-sheet";

// Makes the emergency tracks of a playlist (spec 231): one stereo WAV for each entry and a cue card, written one at a time into a new,
// dated folder. Each song is loaded, mixed, checked and dropped before the next, so a long set never holds every file in memory.

export const CUE_CARD_NAME = "00 Cue card.txt";

export interface EmergencyProgress {
  done: number;
  total: number;
  /** The song being made, or "" while the cue card is written */
  title: string;
}

export interface EmergencyOptions {
  signal?: AbortSignal;
  onProgress?: (progress: EmergencyProgress) => void;
  now?: Date;
  load?: (id: string) => Promise<ExportSong>;
  save?: typeof host.song.saveFolder;
}

/** The folder the tracks went to, or null when the folder picker was cancelled or the export was stopped. Throws on a failed song. */
export async function makeEmergencyTracks(playlist: Playlist, songs: readonly LibrarySong[], options: EmergencyOptions = {}): Promise<string | null> {
  const byId = new Map(songs.map((song) => [song.id, song]));
  const missing = playlist.songs.findIndex((id) => !byId.has(id));
  if (missing !== -1) throw new Error(`Entry ${missing + 1} of the playlist is no longer in the library.`);
  if (!playlist.songs.length) throw new Error("The playlist has no songs.");
  const entries = playlist.songs.map((id) => byId.get(id)!);
  const files = emergencyFileNames(entries.map((song) => song.title));
  const now = options.now ?? new Date();
  const load = options.load ?? loadSongForExport;
  const save = options.save ?? host.song.saveFolder.bind(host.song);
  const firstFile = new Map<string, string>();
  const cues: CueEntry[] = [];
  const names = [...files, CUE_CARD_NAME];
  const next = async (index: number): Promise<Uint8Array | null> => {
    if (options.signal?.aborted) return null;
    if (index === files.length) {
      options.onProgress?.({ done: files.length, total: files.length, title: "" });
      return new TextEncoder().encode(cueCard(playlist.name, now, cues));
    }
    const song = entries[index];
    options.onProgress?.({ done: index, total: files.length, title: song.title });
    const loaded = await load(song.id);
    if (options.signal?.aborted) return null;
    const { kept, left } = routeTracks(loaded.routes);
    const { audio, peak } = mixDown({
      stems: loaded.stems,
      keys: kept,
      gains: loaded.gains,
      pans: loaded.pans,
      rate: loaded.rate,
      trimStart: loaded.shape.trimStart,
      trimEnd: loaded.shape.trimEnd,
      fadeIn: loaded.shape.fadeIn ?? 0,
      fadeOut: loaded.shape.fadeOut ?? 0,
      gain: loaded.gain,
    });
    const turnedDownDb = fitUnderCeiling(audio, peak);
    const bytes = encodeWav(audio, 16);
    const frames = audio.channels[0].length;
    const problem = checkWritten(bytes, { frames, sampleRate: audio.sampleRate });
    if (problem) throw new Error(`"${song.title}" did not pass its check after it was made: ${problem}`);
    const number = files[index].split(" ")[0];
    cues.push({
      file: files[index],
      title: song.title,
      seconds: frames / audio.sampleRate,
      playing: playingNotes(song),
      patch: playlist.overrides?.[index]?.unplugged?.patch?.trim() || undefined,
      drums: loaded.drums ? { heard: loaded.drums.plays, insteadOfPedal: loaded.drums.choice === "pedal" } : null,
      left,
      turnedDownDb,
      silent: peak < SILENT_PEAK,
      sameAs: firstFile.get(song.id),
    });
    if (!firstFile.has(song.id)) firstFile.set(song.id, number);
    return bytes;
  };
  return save(emergencyFolderName(playlist.name, now), names, "Choose where to put the emergency tracks", next);
}
