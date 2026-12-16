import type { BeatGrid } from "../band/beat-grid";
import { beatInBar, gridBeatAtOrAfter } from "../band/timing";
import { pcmMemoryShape, sharedPlaybackBuffer, sharePlaybackPcm } from "../audio/playback-pcm";
import type { PcmAudio, Stems } from "../types";
import { countApplies, countLeadSeconds, type DrummerCount } from "../performance/drummer-count";
import { orderedKeys } from "../tracks";
import { beatSeconds, clicksWhilePlaying, clicksWhileStopped, preRollStart, type MetronomeMode } from "../performance/rhythm";
import { audioTimeOf, beatAtOrAfter, gridClicks, gridStart, songTimeAt, type GridCursor, type Segment } from "../performance/timeline";
import { clampRate } from "../performance/speed";
import { equalPowerCurve, playRange, CROSSFADE_MAX_S, type PlayRange } from "../performance/transition";
import type { EndBehaviour, SongShape } from "../performance/song-shape";
import { createPlaybackEngine, type PlaybackEngine } from "../audio/playback-engine";
import { stemGains, type Mix } from "./mix";
import { type BusName, type OutputConfig } from "../audio/outputs";
import { clickAccent, clickNote, clickNotes, resolveCountInSound, type ClickSound, type CountInSound } from "../performance/click-sound";
import { variantTrack, type BandTracks } from "../band/extras";
import type { BandVariant } from "../band/live-variants";
import { SYNTH, SYNTH_SECONDS, synthClick } from "./click-voices";

// Plays a song's tracks in sync through WebAudio: one buffer source per track → its gain (mixer) → its pan → a fade (the song's
// fades and any crossfade) → an analyser (level meter) → the track's bus. A track is a split's stem or an imported one (see
// tracks.ts). Pausing or seeking restarts the sources at the new position.
//
// The metronome is one grid of clicks. While the song plays it follows the song's timeline (see timeline.ts), so a count-in
// (clicks before the audio) and a pre-roll (audio that starts before the requested position) keep the same bar phase, and a jump
// keeps it too. While stopped, a rehearsal grid starts from the moment it is switched on and never touches the song. Clicks go to
// the click bus, which can be sent to its own output.
//
// A jump is scheduled ahead on the audio clock: the stems stop at its boundary and restart at the target, sample-accurately, so
// nothing has to be late. The jump can be cancelled until shortly before the boundary.
//
// Songs in a set share one engine (one AudioContext and output router). A song can hand over to the next one: the next song starts
// on the same clock at the join, and this song fades out and stops at the join's end. The session takes the next song over before
// the join is heard. Until then either song can be paused, which cancels the hand-over.

/** Which bus each track plays on, keyed by track name. A track without an entry plays on Main. */
export type TrackBuses = Partial<Record<string, BusName>>;

const RAMP_S = 0.015;
/** A jump that would start in the past starts this far from now. */
const JUMP_MIN_S = 0.05;
/** A jump can be cancelled until this long before it takes effect. The metronome reads this far ahead, so a cancel must come first. */
const JUMP_CANCEL_S = 0.15;
/** While a song loops, the next pass is scheduled once the current one is this close to its end */
const LOOP_AHEAD_S = 1;
const LOOP_CHECK_MS = 50;

interface Voice {
  buffer: AudioBuffer;
  gain: GainNode;
  bandGain?: GainNode;
  input: GainNode;
  pan: StereoPannerNode;
  fade: GainNode;
  analyser: AnalyserNode;
  source: AudioBufferSourceNode | null;
}

/** A jump waiting on the audio clock: the sources it replaces, and the song end the segment before it had. */
interface PreparedJump {
  when: number;
  previous: AudioBufferSourceNode[];
  end: number;
  timer: ReturnType<typeof setTimeout>;
  /** The buffers and rate the stems played before a render swap, so a cancelled swap can go back to them */
  restore: { rate: number; buffers: Partial<Record<string, AudioBuffer>> } | null;
  /** An exit bar that had begun when the jump was armed and was cut at it, which a cancel lets play to its end */
  exit: PendingExit | null;
}

/** A vamp's exit bar (band/vamp.ts): for each track that has one, its audio, and the span of song time it plays in place of. */
export interface ExitBar {
  from: number;
  to: number;
  tracks: Record<string, PcmAudio>;
}

/** An exit bar that is waiting on the audio clock or playing: the sources it uses, per track, and when it begins on the audio clock. */
interface PendingExit {
  when: number;
  /** The audio time the track's own audio resumes, which is where the exit bar ends */
  resumeAt: number;
  /** The audio time the song's own end was due, which a cancelled exit puts back */
  end: number;
  parts: { name: string; main: AudioBufferSourceNode; exit: AudioBufferSourceNode; resume: AudioBufferSourceNode }[];
  timer: ReturnType<typeof setTimeout>;
}

/** A render of the song: the rate its buffers play at, and one buffer per stem, holding song time divided by the rate. */
export interface RenderedBuffers {
  rate: number;
  buffers: Partial<Record<string, AudioBuffer>>;
}

export interface MetronomeSettings {
  mode: MetronomeMode;
  bpm: number;
  beats: number;
  volume: number;
  firstBeat?: number;
  grid?: BeatGrid;
  /** The click's sound; the plain blip when unset */
  sound?: ClickSound;
  /** The count-in's sound; follows `sound` when unset */
  countInSound?: CountInSound;
}

/** Lead-in for one start. Both are in beats of `bpm`; a missing or zero value means none. */
export interface Lead {
  /** The song's written tempo, which the metronome uses. Defaults to the metronome's tempo. The count-in runs at this times the song's rate. */
  bpm?: number;
  /** Clicks before the audio starts; the first is on the downbeat */
  countInBeats?: number;
  /** Audio starts this many beats before the requested position */
  preRollBeats?: number;
  /** Seconds from the call until the audio clock starts the song, so the MIDI chase can go out first. Missing means none. */
  startDelay?: number;
  /**
   * The drummer's count. It plays beside the metronome's count-in, each ending where the song begins, and only when the start is from the
   * beginning of the song. A join does not pass it: a count-in makes no sense under a crossfade.
   */
  drummer?: DrummerCount;
}

/** One click as it is scheduled: `when` is on the main audio clock, and `beat` counts from 0 on the downbeat of a bar of `beats`. */
export interface ClickEvent {
  when: number;
  beat: number;
  beats: number;
  sound: ClickSound;
}

export type { SongShape };

/** When the next song starts and when this one stops, both on the audio clock. A fade of `fadeLength` runs between them. */
export interface Join {
  startAt: number;
  fadeLength: number;
  stopAt: number;
  /** The next song's lead-in: its count-in comes before `startAt` is heard */
  lead: Lead;
}

/** Drops an ended or stopped node's native buffer reference. The player's canonical PCM is owned separately. */
function releaseSource(source: AudioScheduledSourceNode): void {
  source.onended = null;
  if ("buffer" in source) source.buffer = null;
  source.disconnect();
}

/** A one-shot buffer source frees its native reference when it ends, including sources replaced by a repeat. */
function bufferSource(ctx: BaseAudioContext): AudioBufferSourceNode {
  const source = ctx.createBufferSource();
  source.onended = () => releaseSource(source);
  return source;
}

/** A section call starts on the click beat whose song time is within this many seconds of its own. */
const GUIDE_MATCH_S = 0.002;

/** Stops and forgets every click in `clicks`: blips and drum samples alike. */
function silence(clicks: Set<AudioScheduledSourceNode>): void {
  for (const source of clicks) {
    source.stop();
    source.disconnect();
  }
  clicks.clear();
}

/** Seconds per beat of a lead-in tempo, or 0 when the tempo is not usable. */
function beatInterval(bpm: number): number {
  return Number.isFinite(bpm) && bpm > 0 ? beatSeconds(bpm) : 0;
}

/** A fade length the player can ramp: finite, not negative, and not longer than a fade may be. */
function fadeSeconds(value: number | undefined): number {
  return Number.isFinite(value) ? Math.max(0, Math.min(CROSSFADE_MAX_S, value!)) : 0;
}

/**
 * Fills a song's buffers and yields between one channel and the next, so that a long copy does not hold the renderer. Uses the
 * scheduler where the page has one, and a timer otherwise.
 */
export function yieldToMain(): Promise<void> {
  const scheduler = (globalThis as { scheduler?: { yield?: () => Promise<void> } }).scheduler;
  if (scheduler?.yield) return scheduler.yield();
  return new Promise((resolve) => setTimeout(resolve, 0));
}

/**
 * Players that have not been disposed, for the memory estimate (spec 127). Weak references: measuring must never keep a player, and
 * the audio it holds, alive after the rest of the app has let go of it.
 */
const livePlayers = new Set<WeakRef<StemPlayer>>();

/** The audio each live player holds, by song: what the memory line in MIDI health adds up. */
export function liveAudio(): { player: StemPlayer; rate: number; tracks: { channels: number; frames: number; key: object }[] }[] {
  const players: StemPlayer[] = [];
  for (const ref of livePlayers) {
    const player = ref.deref();
    if (player) players.push(player);
    else livePlayers.delete(ref);
  }
  return players.map((player) => ({ player, rate: player.playbackRate, tracks: player.bufferShapes() }));
}

export class StemPlayer {
  /** This player's entry in `livePlayers`. */
  private readonly liveRef = new WeakRef<StemPlayer>(this);
  /** The playable range, in song seconds. Trim and the file's length both set it. */
  private range: PlayRange;
  /** The song's length in song seconds, before any trim. The buffers may be a render of it, so this is not their own length. */
  private readonly fileLength: number;
  /** The rate the buffers play at. One song second takes 1 / rate seconds of audio. */
  private rate: number;
  /** The song's tracks, in the order the mixer shows them (see `orderedKeys`) */
  readonly names: string[];
  private readonly engine: PlaybackEngine;
  private readonly ownsEngine: boolean;
  private readonly sharePcm: boolean;
  private readonly ctx: AudioContext;
  private readonly router: PlaybackEngine["router"];
  private fadeIn: number;
  private fadeOut: number;
  private endBehaviour: EndBehaviour = "next";
  private loopTimer: ReturnType<typeof setInterval> | null = null;
  private voices: Record<string, Voice>;
  private readonly bandTracks: BandTracks;
  private bandMode: BandVariant = "normal";
  private bandSwitch: { from: number; at: number; to: BandVariant } | null = null;
  private disposed = false;
  /** Set once the nodes are released. A mixer effect can still reach a closed player, so mix and routing changes are ignored then. */
  private released = false;
  /** The song's timeline on the audio clock. A jump appends a segment. Empty until something has been started. */
  private segments: Segment[] = [];
  private prepared: PreparedJump | null = null;
  /** The exit bar of a vamp that is on its way or playing. At most one at a time. */
  private exit: PendingExit | null = null;
  private offset = 0;
  /** The position the last start asked for. A pause during the count-in returns here, not to the pre-roll start. */
  private resumeAt = 0;
  private playing = false;
  /** The song this one has handed over to, until the session takes it or the hand-over is cancelled */
  private next: StemPlayer | null = null;
  /** Whether this song has handed over. Its stems then run on to `tailEnd`, and the song is not rehearsed afterwards. */
  private handedOver = false;
  /** Audio time at which the last stem of a handed-over song stops */
  private tailEnd = 0;
  private metronome: MetronomeSettings = { mode: "off", bpm: 120, beats: 4, volume: 0.25 };
  private clickTimer: ReturnType<typeof setInterval> | null = null;
  private clicks = new Set<AudioScheduledSourceNode>();
  /** Count-in clicks have their own set: a metronome change restarts the grid and must not cut the count-in short. */
  private countInClicks = new Set<AudioScheduledSourceNode>();
  /** Decoded drum samples for the click sounds, by drum note. A note with no buffer yet (or one that failed to load) clicks as the blip. */
  private clickBuffers = new Map<number, AudioBuffer>();
  private clickLoading = new Set<number>();
  /** Your own samples for the "custom" sound: one for the downbeat and one for the other beats. A missing slot clicks as the blip. */
  private customBuffers: { down?: AudioBuffer; other?: AudioBuffer } = {};
  /** The spoken section calls (spec 230): each plays on the click output at the click beat with the same song time. */
  private guides: { time: number; buffer: AudioBuffer }[] = [];
  /** Told about every click as it is scheduled, so the MIDI click can send the same beat. See `setClickListener`. */
  private clickListener: ((click: ClickEvent) => void) | null = null;
  /** Called when playback stops or is cut, so a MIDI click can drop the clicks it has not sent yet. */
  onClicksStopped: (() => void) | null = null;
  /** Whether the built-in sound still plays while the MIDI click is on. */
  private clickAudible = true;
  /** One bar of Listen, kept apart so a metronome change does not cut it off. */
  private previewing = new Set<AudioScheduledSourceNode>();
  private meterBuffer = new Float32Array(2048);
  private unlisten: () => void;
  /** Called when playback reaches the end on its own */
  onEnded: (() => void) | null = null;
  /** Called when a loop pass is scheduled: at song time `at` the song jumps back to `to`, and the jump takes effect at audio time `when`. */
  onLoopScheduled: ((loop: { to: number; at: number; when: number }) => void) | null = null;
  /** Called when an output cannot be used and audio falls back to the default output */
  onOutputWarning: ((message: string) => void) | null = null;

  /**
   * `engine` is the context and outputs this song plays on. Without one the player makes its own and closes it on dispose; a session
   * passes the shared engine so that songs in a set play on one clock.
   */
  /**
   * `stems` are the song's stems, or a render of them at `rate` (see `renderBuffers`). Shape and fades are in song seconds.
   * `sharePcm` lets the song store read samples from the filled playback buffers instead of keeping a second decoded copy.
   */
  constructor(stems: Stems, engine?: PlaybackEngine, shape: SongShape = {}, fill: "now" | "later" = "now", rate = 1, options: { sharePcm?: boolean; bandTracks?: BandTracks } = {}) {
    this.sharePcm = options.sharePcm === true;
    this.bandTracks = options.bandTracks ?? {};
    this.names = orderedKeys(Object.keys(stems).filter((name) => stems[name]));
    if (!this.names.length) throw new Error("There are no stems to play.");
    this.rate = clampRate(rate);
    // The longest stem sets the length: a generated part may ring on past the song (spec 136), and the shorter stems just end.
    const seconds = this.names.map((name) => pcmMemoryShape(stems[name]!).frames / stems[name]!.sampleRate);
    this.fileLength = Math.max(...seconds) * this.rate;
    this.range = playRange(this.fileLength, shape);
    this.offset = this.range.start;
    this.fadeIn = fadeSeconds(shape.fadeIn);
    this.fadeOut = fadeSeconds(shape.fadeOut);
    this.endBehaviour = shape.endBehaviour ?? "next";
    this.ownsEngine = !engine;
    this.engine = engine ?? createPlaybackEngine();
    this.ctx = this.engine.ctx;
    this.router = this.engine.router;
    this.unlisten = this.engine.onWarning((message) => this.onOutputWarning?.(message));
    livePlayers.add(this.liveRef);
    this.voices = Object.fromEntries(
      this.names.map((name) => {
        const pcm = stems[name]!;
        const shared = this.sharePcm ? sharedPlaybackBuffer(pcm) : undefined;
        const buffer = shared ?? this.ctx.createBuffer(pcm.channels.length, pcm.channels[0].length, pcm.sampleRate);
        if (fill === "now" && !shared) {
          pcm.channels.forEach((ch, c) => buffer.copyToChannel(ch as Float32Array<ArrayBuffer>, c));
          if (this.sharePcm) sharePlaybackPcm(pcm, buffer);
        }
        const gain = this.ctx.createGain();
        const pan = this.ctx.createStereoPanner();
        const fade = this.ctx.createGain();
        const analyser = this.ctx.createAnalyser();
        analyser.fftSize = this.meterBuffer.length;
        const band = this.bandTracks[name];
        const bandGain = band ? this.ctx.createGain() : undefined;
        if (bandGain) {
          bandGain.gain.value = band.variant ? 0 : 1;
          bandGain.connect(gain);
        }
        gain.connect(pan);
        pan.connect(fade);
        fade.connect(analyser);
        analyser.connect(this.router.buses.main);
        return [name, { buffer, gain, bandGain, input: bandGain ?? gain, pan, fade, analyser, source: null }];
      }),
    );
  }

  /**
   * Builds a player whose buffers are filled a channel at a time, yielding between channels, so a long song does not block the
   * renderer. The player is not used until the returned promise resolves.
   */
  static async create(
    stems: Stems,
    engine?: PlaybackEngine,
    shape: SongShape = {},
    pause: () => Promise<void> = yieldToMain,
    rate = 1,
    options: { sharePcm?: boolean; bandTracks?: BandTracks } = {},
  ): Promise<StemPlayer> {
    const player = new StemPlayer(stems, engine, shape, "later", rate, options);
    try {
      for (const name of player.names) {
        const pcm = stems[name]!;
        const buffer = player.voice(name).buffer;
        if (player.sharePcm && sharedPlaybackBuffer(pcm) === buffer) continue;
        for (let c = 0; c < pcm.channels.length; c++) {
          buffer.copyToChannel(pcm.channels[c] as Float32Array<ArrayBuffer>, c);
          await pause();
        }
        if (player.sharePcm) sharePlaybackPcm(pcm, buffer);
      }
      return player;
    } catch (error) {
      await player.dispose();
      throw error;
    }
  }

  /** Shape of each track's buffer, read without touching its samples. `key` is the buffer, so a buffer shared between players counts once. */
  bufferShapes(): { channels: number; frames: number; key: object }[] {
    return Object.values(this.voices).map(({ buffer }) => {
      return { channels: buffer.numberOfChannels, frames: buffer.length, key: buffer };
    });
  }

  private voice(name: string): Voice {
    return this.voices[name]!;
  }

  /** Song time where the playable range ends. Trim and the file's length both set it. */
  get duration(): number {
    return this.range.end;
  }

  /** The file's length in seconds, before any trim */
  get length(): number {
    return this.fileLength;
  }

  /** Song time where the playable range starts */
  get start(): number {
    return this.range.start;
  }

  /** What the song does at its end. The session reads it to decide whether the playlist goes on. */
  get behaviour(): EndBehaviour {
    return this.endBehaviour;
  }

  /**
   * Sets what the song does at its end. A playlist entry's override replaces the song's own when the entry becomes the playing one, so a
   * loop override loops inside the player as it would for a song saved as a loop.
   */
  setEndBehaviour(behaviour: EndBehaviour): void {
    this.endBehaviour = behaviour;
    if (this.playing) this.updateLoop();
  }

  /**
   * Applies a new trim, fades and end behaviour. A trim change while the song plays moves its stop at once. Fades apply from the next
   * start, because the ramps of a playing song are already scheduled.
   */
  setShape(shape: SongShape): void {
    const duration = this.duration;
    this.range = playRange(this.fileLength, shape);
    this.fadeIn = fadeSeconds(shape.fadeIn);
    this.fadeOut = fadeSeconds(shape.fadeOut);
    this.endBehaviour = shape.endBehaviour ?? "next";
    if (this.offset >= this.duration || this.offset < this.start) this.offset = this.start;
    if (this.playing && this.duration !== duration) {
      this.segments[this.segments.length - 1].songEnd = this.duration;
      const end = audioTimeOf(this.segments, this.duration);
      for (const name of this.names) this.voice(name).source?.stop(end);
    }
    if (this.playing) this.updateLoop();
  }

  get isPlaying(): boolean {
    return this.playing;
  }

  /**
   * False when the audio context is held (suspended, interrupted or closed) by the system or a device change, so nothing reaches the
   * outputs and the audio clock stands still (spec 213). A context that reports no state counts as running.
   */
  get audioRunning(): boolean {
    const state = this.ctx.state as string | undefined;
    return state !== "suspended" && state !== "interrupted" && state !== "closed";
  }

  /** Playback position in seconds. Negative during a count-in. */
  get position(): number {
    if (!this.playing) return this.offset;
    return Math.min(this.duration, songTimeAt(this.segments, this.ctx.currentTime));
  }

  /** The audio clock now, so the session can map audio times onto the MIDI clock. */
  get audioNow(): number {
    return this.ctx.currentTime;
  }

  /**
   * The MIDI clock time (performance.timeOrigin + performance.now(), in ms) at which the audio clock reads `ctxTime` (spec 186). It is
   * read from the browser's output timestamp, one matched pair of audio and performance time, less the reported output latency, so it
   * means the same as the older two-read mapping (the audio clock now against the performance clock now) without its jitter: the two
   * reads were taken at different moments and the audio clock only moves once per render block. The loop-back cue delay still adds the
   * time to the speakers on top. Falls back to the two reads when the browser gives no timestamp yet.
   */
  clockOf(ctxTime: number): number {
    const stamp = typeof this.ctx.getOutputTimestamp === "function" ? this.ctx.getOutputTimestamp() : null;
    const contextTime = stamp?.contextTime ?? 0;
    const performanceTime = stamp?.performanceTime ?? 0;
    if (contextTime > 0 && performanceTime > 0) {
      const latencyMs = (Number.isFinite(this.ctx.outputLatency) ? this.ctx.outputLatency : 0) * 1000;
      return performance.timeOrigin + performanceTime - latencyMs + (ctxTime - contextTime) * 1000;
    }
    return performance.timeOrigin + performance.now() + (ctxTime - this.ctx.currentTime) * 1000;
  }

  /** The song position and the MIDI clock time it plays at, as one consistent pair (see `clockOf`). For the MIDI scheduler's checkpoints. */
  checkpoint(): { position: number; at: number } {
    if (!this.playing) return { position: this.offset, at: performance.timeOrigin + performance.now() };
    const now = this.ctx.currentTime;
    return { position: Math.min(this.duration, songTimeAt(this.segments, now)), at: this.clockOf(now) };
  }

  /** The audio time at which song time `at` plays on the current timeline. Only meaningful while playing. */
  audioTimeOf(at: number): number {
    return audioTimeOf(this.segments, at);
  }

  async play(lead: Lead = {}): Promise<void> {
    if (this.playing) return;
    // Rehearsal clicks stop at once; the song's own grid takes over below.
    this.stopMetronome();
    await this.router.resume();
    if (this.offset >= this.duration) this.offset = this.start;
    const bpm = lead.bpm ?? this.metronome.bpm;
    this.resumeAt = this.offset;
    if (lead.preRollBeats && beatInterval(bpm)) this.offset = preRollStart(this.offset, lead.preRollBeats, bpm);
    this.launch(this.ctx.currentTime + 0.02 + (lead.startDelay ?? 0), this.offset, lead, 0);
  }

  /**
   * Starts the song at audio time `clickAt`, from song time `from`. The count-in, when there is one, comes first, so the audio begins
   * after it. A crossfade of `crossfadeIn` seconds fades the song in with its curve instead of the song's own fade in.
   */
  private launch(clickAt: number, from: number, lead: Lead, crossfadeIn: number): void {
    const bpm = lead.bpm ?? this.metronome.bpm;
    // The count-in is counted at the song's tempo times its rate, so it is as long as the audio it leads.
    const interval = beatInterval(bpm) / this.rate;
    const clicks = (lead.countInBeats ?? 0) * interval;
    const drummer = this.voices[lead.drummer?.track ?? ""] && countApplies(lead.drummer, from) ? lead.drummer : undefined;
    const start = clickAt + Math.max(clicks, countLeadSeconds(drummer, from, this.rate));
    for (const name of this.names) {
      const v = this.voice(name);
      const source = bufferSource(this.ctx);
      source.buffer = v.buffer;
      source.connect(v.input);
      source.start(start, from / this.rate);
      source.stop(start + (this.duration - from) / this.rate);
      v.source = source;
    }
    this.scheduleFades(start, from, crossfadeIn);
    this.watchEnd();
    this.segments = [{ ctxStart: start, songStart: from, songEnd: this.duration, rate: this.rate }];
    this.playing = true;
    // Each count ends where the song starts, so the longer of the two begins at clickAt.
    if (lead.countInBeats) this.scheduleCountIn(start - clicks, lead.countInBeats, interval);
    if (drummer) this.scheduleDrummer(drummer, start);
    this.startPlayingGrid();
    this.updateLoop();
  }

  /**
   * Plays the drummer's count through its track's voice so that it follows the song's rate: a song at another speed is counted at that
   * speed, with the pitch moving with it (the count is a click, not a stretched render).
   */
  private scheduleDrummer(count: DrummerCount, songStart: number): void {
    const pcm = count.audio;
    const buffer = this.ctx.createBuffer(pcm.channels.length, pcm.channels[0].length, pcm.sampleRate);
    pcm.channels.forEach((channel, c) => buffer.copyToChannel(channel as Float32Array<ArrayBuffer>, c));
    const source = bufferSource(this.ctx);
    source.buffer = buffer;
    source.playbackRate.value = this.rate;
    source.connect(this.voice(count.track).input);
    source.start(songStart + count.start / this.rate);
    this.countInClicks.add(source);
    source.onended = () => {
      this.countInClicks.delete(source);
      releaseSource(source);
    };
  }

  /** Keeps the loop timer running while a looping song plays, and stops it otherwise. */
  private updateLoop(): void {
    const wanted = this.playing && this.endBehaviour === "loop";
    if (wanted && !this.loopTimer) this.loopTimer = setInterval(() => this.keepLooping(), LOOP_CHECK_MS);
    else if (!wanted && this.loopTimer) {
      clearInterval(this.loopTimer);
      this.loopTimer = null;
    }
  }

  /**
   * Schedules the next pass of a looping song once the current one is close to its end: a jump back to the trimmed start, placed on
   * the audio clock, so the loop has no gap.
   */
  private keepLooping(): void {
    if (!this.playing || this.next || this.prepared || this.endBehaviour !== "loop" || this.duration <= this.start) return;
    const remaining = this.audioTimeOf(this.duration) - this.ctx.currentTime;
    if (remaining > LOOP_AHEAD_S || remaining < JUMP_MIN_S) return;
    const when = this.prepareJump(this.start, this.duration);
    if (when !== null) this.onLoopScheduled?.({ to: this.start, at: this.duration, when });
  }

  /** Ramps every stem's fade for a start at `start` from song time `from`: a crossfade's curve in, or the song's own fades. */
  private scheduleFades(start: number, from: number, crossfadeIn: number): void {
    const end = start + (this.duration - from) / this.rate;
    for (const name of this.names) {
      const { fade } = this.voice(name);
      fade.gain.cancelScheduledValues(start);
      if (crossfadeIn > 0) {
        fade.gain.setValueCurveAtTime(equalPowerCurve("in"), start, crossfadeIn);
        continue;
      }
      if (this.fadeIn > 0) {
        fade.gain.setValueAtTime(0, start);
        fade.gain.linearRampToValueAtTime(1, start + this.fadeIn);
      } else fade.gain.setValueAtTime(1, start);
      if (this.fadeOut > 0) {
        fade.gain.setValueAtTime(1, Math.max(start, end - this.fadeOut));
        fade.gain.linearRampToValueAtTime(0, end);
      }
    }
  }

  pause(): void {
    this.cancelChain();
    if (!this.playing) return;
    const at = this.position;
    this.offset = at < 0 ? this.resumeAt : Math.max(0, at);
    this.playing = false;
    this.stopSources();
    this.startRehearsal();
  }

  async seek(seconds: number): Promise<void> {
    const t = Math.max(this.start, Math.min(this.duration, seconds));
    if (!this.playing) {
      this.offset = t;
      return;
    }
    this.pause();
    this.offset = t;
    await this.play();
  }

  /**
   * Hands over to `next`. It starts on this clock at `join.startAt` (after its count-in), and this song fades out over
   * `join.fadeLength` and stops at `join.stopAt`. Playback carries on until then, so the session can take the next song over first.
   * Returns false when there is nothing to hand over to: this song is not playing, already has a next song, or the join is in the past.
   */
  chainNext(next: StemPlayer, join: Join): boolean {
    if (!this.playing || this.next || next.ctx !== this.ctx || join.startAt < this.ctx.currentTime) return false;
    this.next = next;
    // An exit bar that has not begun is taken back; one that has begun ends with the hand-over.
    if (!this.cancelExit()) this.dropExit(join.stopAt);
    this.stopMetronome();
    for (const name of this.names) {
      const { fade, source } = this.voice(name);
      if (join.fadeLength > 0) {
        fade.gain.cancelScheduledValues(join.startAt);
        fade.gain.setValueCurveAtTime(equalPowerCurve("out"), join.startAt, join.fadeLength);
      }
      // A later stop replaces the stop that was set for the song's own end.
      source?.stop(join.stopAt);
    }
    this.tailEnd = join.stopAt;
    next.resumeAt = next.start;
    next.launch(join.startAt, next.start, join.lead, join.fadeLength);
    return true;
  }

  /** Gives the next song to the caller, which takes it over. This song's own end no longer stops anything else. */
  detachNext(): StemPlayer | null {
    const next = this.next;
    this.next = null;
    this.handedOver = next !== null;
    return next;
  }

  /** Undoes a hand-over that has not been taken: the next song stops, and this song keeps its own fades and end. */
  cancelChain(): void {
    const next = this.next;
    if (!next) return;
    this.next = null;
    const now = this.ctx.currentTime;
    const end = audioTimeOf(this.segments, this.duration);
    for (const name of this.names) {
      const { fade, source } = this.voice(name);
      fade.gain.cancelScheduledValues(now);
      fade.gain.setValueAtTime(1, now);
      source?.stop(end);
    }
    next.stopNow();
    this.startPlayingGrid();
  }

  /** Stops this song at once, with no rehearsal grid. Used for a hand-over that was cancelled. */
  private stopNow(): void {
    this.playing = false;
    this.stopSources();
  }

  /**
   * Schedules a jump: at song time `at` the stems stop and restart at song time `to`, sample-accurately on the audio clock.
   * A jump that would start in the past starts JUMP_MIN_S from now. Returns the audio time it takes effect, or null when nothing
   * plays or another jump is still waiting.
   */
  prepareJump(to: number, at: number, render?: RenderedBuffers): number | null {
    if (!this.playing || this.prepared) return null;
    // An exit bar that has not begun is taken back, so a jump that is cancelled later finds the tracks as they were. One that has begun is cut at
    // the jump (dropExit below).
    this.cancelExit();
    const last = this.segments[this.segments.length - 1];
    const when = Math.max(this.ctx.currentTime + JUMP_MIN_S, audioTimeOf(this.segments, at));
    // A render swap plays the new buffers from the jump on, at their rate. The old buffers stay with the record for a cancel.
    const rate = render?.rate ?? this.rate;
    const restore = render ? { rate: this.rate, buffers: Object.fromEntries(this.names.map((name) => [name, this.voice(name).buffer])) } : null;
    const previous: AudioBufferSourceNode[] = [];
    for (const name of this.names) {
      const v = this.voice(name);
      const source = bufferSource(this.ctx);
      source.buffer = render?.buffers[name] ?? v.buffer;
      source.connect(v.input);
      source.start(when, to / rate);
      source.stop(Math.max(when, when + (this.duration - to) / rate));
      previous.push(v.source!);
      v.source = source;
      if (render?.buffers[name]) v.buffer = render.buffers[name];
    }
    if (render) this.rate = render.rate;
    for (const old of previous) old.stop(when);
    const cut = this.dropExit(when);
    this.watchEnd();
    const end = last.songEnd;
    last.songEnd = at;
    this.segments.push({ ctxStart: when, songStart: to, songEnd: this.duration, rate });
    // The jump has taken effect once the clock passes `when`; after that it cannot be cancelled and the record is no longer needed.
    const timer = setTimeout(
      () => {
        if (this.prepared?.when === when) this.prepared = null;
      },
      (when - this.ctx.currentTime) * 1000 + 50,
    );
    this.prepared = { when, previous, end, timer, restore, exit: cut };
    return when;
  }

  /**
   * Plays a vamp's exit bar in place of the vamp's last bar, for the tracks that have one: at song time `bar.from` each such track's own
   * audio stops and its exit audio plays, and at `bar.to` the track's own audio carries on from there. The other tracks, the timeline and the
   * metronome are not touched, so MIDI cues and clicks stay where they were. Scheduled on the audio clock, so the swap is sample-accurate.
   * Returns the audio time the exit begins, or null when it cannot be placed: nothing is playing, a jump or another exit is waiting, the song
   * is at another speed than the exit was rendered at, or the bar is less than JUMP_MIN_S away. The song then plays on as it is.
   */
  scheduleExit(bar: ExitBar): number | null {
    if (!this.playing || this.next || this.prepared || this.exit || this.rate !== 1) return null;
    const names = this.names.filter((name) => bar.tracks[name]);
    const last = this.segments[this.segments.length - 1];
    if (!names.length || !last || bar.from < last.songStart || bar.to > this.duration || !(bar.to > bar.from)) return null;
    const when = audioTimeOf(this.segments, bar.from);
    if (when < this.ctx.currentTime + JUMP_MIN_S) return null;
    const resumeAt = when + (bar.to - bar.from);
    const end = audioTimeOf(this.segments, this.duration);
    const parts: PendingExit["parts"] = names.map((name) => {
      const v = this.voice(name);
      const pcm = bar.tracks[name];
      const buffer = this.ctx.createBuffer(pcm.channels.length, pcm.channels[0].length, pcm.sampleRate);
      pcm.channels.forEach((channel, c) => buffer.copyToChannel(channel as Float32Array<ArrayBuffer>, c));
      const exit = bufferSource(this.ctx);
      exit.buffer = buffer;
      exit.connect(v.input);
      exit.start(when);
      const main = v.source!;
      main.stop(when);
      const resume = bufferSource(this.ctx);
      resume.buffer = v.buffer;
      resume.connect(v.input);
      resume.start(resumeAt, bar.to);
      resume.stop(end);
      v.source = resume;
      return { name, main, exit, resume };
    });
    this.watchEnd();
    // The record is forgotten once the exit has played, so the next pass of a loop can have its own.
    const timer = setTimeout(
      () => {
        if (this.exit?.when === when) this.exit = null;
      },
      (resumeAt - this.ctx.currentTime) * 1000 + 100,
    );
    this.exit = { when, resumeAt, end, parts, timer };
    return when;
  }

  /** The audio time an exit bar begins at, or null when none is waiting or playing. */
  get exitAt(): number | null {
    return this.exit?.when ?? null;
  }

  /**
   * Takes back an exit bar that has not begun: the track goes on playing its own audio. Returns false when the exit is too close to begin to
   * take back cleanly, and it then plays. True when there was nothing to take back.
   */
  cancelExit(): boolean {
    const exit = this.exit;
    if (!exit) return true;
    if (this.ctx.currentTime > exit.when - JUMP_CANCEL_S) return false;
    clearTimeout(exit.timer);
    this.exit = null;
    for (const { name, main, exit: audio, resume } of exit.parts) {
      audio.onended = null;
      audio.stop(0);
      releaseSource(audio);
      resume.onended = null;
      resume.stop(0);
      releaseSource(resume);
      main.stop(exit.end);
      this.voice(name).source = main;
    }
    this.watchEnd();
    return true;
  }

  /**
   * A jump at audio time `when` ends an exit bar with it: what the exit bar plays and what follows it stop there, and an exit bar that
   * had not begun is dropped. The track's own audio before the exit is stopped by the jump itself, as it is for any track.
   */
  private dropExit(when: number): PendingExit | null {
    const exit = this.exit;
    if (!exit) return null;
    clearTimeout(exit.timer);
    this.exit = null;
    for (const { main, exit: audio, resume } of exit.parts) {
      // A stop later than the one the exit gave would let the track's own audio play again beside the exit.
      if (when < exit.when) main.stop(when);
      audio.stop(when);
      resume.stop(when);
    }
    // One that had not begun is gone with the jump; one that had can be given back.
    return when >= exit.when && when < exit.resumeAt ? exit : null;
  }

  /**
   * Builds the buffers of a render of this song at `rate`, one per stem, from the stems the render was made of. Each channel is
   * copied in turn, yielding between them, so a long song does not hold the renderer. The buffers are not played until they are
   * given to `swapRender` or `applyRender`.
   */
  async renderBuffers(stems: Stems, rate: number, pause: () => Promise<void> = yieldToMain): Promise<RenderedBuffers> {
    const buffers: Partial<Record<string, AudioBuffer>> = {};
    for (const name of this.names) {
      const pcm = stems[name];
      if (!pcm) continue;
      const shared = this.sharePcm ? sharedPlaybackBuffer(pcm) : undefined;
      const buffer = shared ?? this.ctx.createBuffer(pcm.channels.length, pcm.channels[0].length, pcm.sampleRate);
      if (!shared) {
        for (let c = 0; c < pcm.channels.length; c++) {
          buffer.copyToChannel(pcm.channels[c] as Float32Array<ArrayBuffer>, c);
          await pause();
        }
        if (this.sharePcm) sharePlaybackPcm(pcm, buffer);
      }
      buffers[name] = buffer;
    }
    return { rate: clampRate(rate), buffers };
  }

  /**
   * Puts a render in place while the song is stopped. Song position is kept, because it is in song time, and the next start plays
   * the new buffers at the new rate.
   */
  applyRender(render: RenderedBuffers): void {
    this.rate = render.rate;
    for (const name of this.names) {
      const buffer = render.buffers[name];
      if (buffer) this.voice(name).buffer = buffer;
    }
  }

  /**
   * The first beat of the metronome's grid at or after the song time that plays `lead` audio seconds from now. The beat grid is
   * in song time, so a render swap lands on a beat of the song at any rate. Without a usable tempo the grid is every second.
   */
  nextBeatAfter(lead: number): number {
    const { bpm } = this.metronome;
    const interval = Number.isFinite(bpm) && bpm > 0 ? 60 / bpm : 1;
    const firstBeat = this.firstBeat();
    const ahead = this.position + lead * this.rate;
    const grid = this.metronome.grid;
    if (grid) {
      const measured = grid.beats[gridBeatAtOrAfter(grid, ahead)];
      if (measured !== undefined) return measured;
    }
    return firstBeat + beatAtOrAfter(ahead, firstBeat, interval) * interval;
  }

  /**
   * Swaps a render in while the song plays, at the first beat that is at least `lead` audio seconds away. The jump keeps the song
   * position: the same song time before and after, on new buffers at the new rate. Returns the song time and the audio time the swap
   * takes effect, or null when a jump is still waiting or the song is not playing. The caller retries then.
   */
  swapRender(render: RenderedBuffers, lead = JUMP_MIN_S): { at: number; when: number } | null {
    if (!this.playing || this.next) return null;
    const at = this.nextBeatAfter(lead);
    const when = this.prepareJump(at, at, render);
    return when === null ? null : { at, when };
  }

  /** The rate the song plays at now. The buffers and the rate change together, so this is also the rate of a render in place. */
  get playbackRate(): number {
    return this.rate;
  }

  /**
   * Undoes a jump that is still waiting: the stems keep playing the passage they were on. Returns false when there is no jump,
   * or when it is too close to take effect to undo cleanly. Then the jump stands.
   */
  cancelJump(): boolean {
    const jump = this.prepared;
    if (!jump || this.ctx.currentTime > jump.when - JUMP_CANCEL_S) return false;
    clearTimeout(jump.timer);
    this.prepared = null;
    if (jump.restore) {
      this.rate = jump.restore.rate;
      for (const name of this.names) if (jump.restore.buffers[name]) this.voice(name).buffer = jump.restore.buffers[name]!;
    }
    this.segments.pop();
    this.segments[this.segments.length - 1].songEnd = jump.end;
    // The stems go back to the song's own end, which a stop set for the jump's boundary has replaced.
    const end = audioTimeOf(this.segments, this.duration);
    this.names.forEach((name, i) => {
      const v = this.voice(name);
      const pending = v.source!;
      pending.onended = null;
      pending.stop(0);
      releaseSource(pending);
      jump.previous[i].stop(end);
      v.source = jump.previous[i];
    });
    if (jump.exit) this.resumeExit(jump.exit);
    this.watchEnd();
    return true;
  }

  /** Puts back an exit bar that a cancelled jump had cut: it plays to its end, and the track resumes after it as before. */
  private resumeExit(exit: PendingExit): void {
    for (const { exit: audio, resume } of exit.parts) {
      audio.stop(exit.end);
      resume.stop(exit.end);
    }
    const timer = setTimeout(
      () => {
        if (this.exit?.when === exit.when) this.exit = null;
      },
      Math.max(0, (exit.resumeAt - this.ctx.currentTime) * 1000 + 100),
    );
    this.exit = { ...exit, timer };
  }

  /** Sends each track to its bus. Tracks without an entry stay on Main. */
  setTrackBuses(routes: TrackBuses): void {
    if (this.released) return;
    for (const name of this.names) {
      const analyser = this.voice(name).analyser;
      analyser.disconnect();
      analyser.connect(this.router.buses[routes[this.bandTracks[name]?.track ?? name] ?? "main"]);
    }
  }

  /** Channels the main device has. */
  get outputChannels(): number {
    return this.router.channels;
  }

  testMainLevel(): void {
    this.router.testMainLevel();
  }

  /** A short tone on one bus, to check that output. */
  testTone(bus: BusName): void {
    this.router.testTone(bus);
  }

  /** Numbered beeps on one side of a bus, for the line check. */
  identify(bus: BusName, side: "left" | "right" | "both", count: number): void {
    this.router.identify(bus, side, count);
  }

  /**
   * Volume, mute, solo and pan, all ramped so a change is heard without a click. `master` scales every track: the song's loudness gain,
   * when the song is normalised.
   */
  setMix(mix: Mix, master = 1): void {
    if (this.released) return;
    const gains = stemGains(mix, this.names.filter((name) => !this.bandTracks[name]?.variant));
    const now = this.ctx.currentTime;
    for (const name of this.names) {
      const v = this.voice(name);
      const mixer = this.bandTracks[name]?.track ?? name;
      v.gain.gain.setTargetAtTime(gains[mixer] * master, now, RAMP_S);
      v.pan.pan.setTargetAtTime(mix[mixer]?.pan ?? 0, now, RAMP_S);
    }
  }

  get liveBandAvailable(): boolean {
    return Object.keys(this.bandTracks).length > 0;
  }

  get renderedBandAvailable(): boolean {
    return Object.values(this.bandTracks).some((track) => track.variant !== undefined);
  }

  private bandLevel(name: string, mode: BandVariant): number {
    const track = this.bandTracks[name];
    if (mode === "out" || (mode === "drums" && track.part !== "drums")) return 0;
    if (track.variant) return track.variant === mode ? 1 : 0;
    return (mode === "lift" || mode === "soft") && this.bandTracks[variantTrack(name, mode)] ? 0 : 1;
  }

  /** Schedules gain automation on the player's clock, without changing its timeline. */
  setBandVariant(mode: BandVariant, time?: number, precedingBar?: number): boolean {
    const now = this.ctx.currentTime;
    if (this.bandSwitch && this.bandSwitch.at <= now) this.commitBandSwitch();
    if (time === undefined) {
      this.bandSwitch = null;
      this.bandMode = mode;
      for (const name of Object.keys(this.bandTracks)) {
        const gain = this.voice(name).bandGain!.gain;
        if (typeof gain.cancelAndHoldAtTime === "function") {
          gain.cancelAndHoldAtTime(now);
          gain.linearRampToValueAtTime(this.bandLevel(name, mode), now + RAMP_S);
        } else {
          gain.cancelScheduledValues(now);
          gain.setValueAtTime(this.bandLevel(name, mode), now);
        }
      }
      return true;
    }
    const when = this.audioTimeOf(time);
    if (!(when > now) || !this.cancelBandSwitch()) return false;
    let from = when;
    for (const [name, track] of Object.entries(this.bandTracks)) {
      const gain = this.voice(name).bandGain!.gain;
      const oldLevel = this.bandLevel(name, this.bandMode);
      const newLevel = this.bandLevel(name, mode);
      if (oldLevel === newLevel) continue;
      const barFade = mode === "out" && track.part === "drums" && precedingBar !== undefined;
      const begin = Math.max(now, barFade ? this.audioTimeOf(precedingBar) : when - RAMP_S);
      const end = barFade ? when : when + RAMP_S;
      gain.setValueCurveAtTime(equalPowerCurve(newLevel > oldLevel ? "in" : "out"), begin, end - begin);
      from = Math.min(from, begin);
    }
    this.bandSwitch = { from, at: when, to: mode };
    return true;
  }

  commitBandSwitch(): boolean {
    if (!this.bandSwitch || this.bandSwitch.at > this.ctx.currentTime) return false;
    this.bandMode = this.bandSwitch.to;
    this.bandSwitch = null;
    return true;
  }

  cancelBandSwitch(): boolean {
    const next = this.bandSwitch;
    if (!next) return true;
    const now = this.ctx.currentTime;
    if (now >= next.at) return false;
    for (const name of Object.keys(this.bandTracks)) {
      const gain = this.voice(name).bandGain!.gain;
      if (now >= next.from && typeof gain.cancelAndHoldAtTime === "function") {
        gain.cancelAndHoldAtTime(now);
        gain.linearRampToValueAtTime(this.bandLevel(name, this.bandMode), now + RAMP_S);
      } else {
        gain.cancelScheduledValues(now);
        gain.setValueAtTime(this.bandLevel(name, this.bandMode), now);
      }
    }
    this.bandSwitch = null;
    return true;
  }

  /** Uses the stems' AudioContext and song-time origin, including after pause/seek. */
  setMetronome(settings: MetronomeSettings): void {
    this.stopMetronome();
    this.metronome = settings;
    this.prepareClickSounds();
    // A song that has handed over keeps no grid of its own: the next song takes the clicks.
    if (this.next) return;
    if (this.playing) this.startPlayingGrid();
    else this.startRehearsal();
  }

  private firstBeat(): number {
    const { firstBeat } = this.metronome;
    return Number.isFinite(firstBeat) && firstBeat! >= 0 ? firstBeat! : 0;
  }

  /** The sounds the metronome and the count-in play now. */
  private sounds(): { sound: ClickSound; countIn: ClickSound } {
    const sound = this.metronome.sound ?? "click";
    return { sound, countIn: resolveCountInSound(this.metronome.countInSound ?? "same", sound) };
  }

  /**
   * Decodes the drum samples the chosen sounds need, once each, so no click waits for a decode. Runs when the settings change, never at
   * Play. A sample that fails to load stays out of the cache and its clicks use the blip.
   */
  private prepareClickSounds(): void {
    const { sound, countIn } = this.sounds();
    const { beats } = this.metronome;
    const wanted = [...new Set([...clickNotes(sound, beats), ...clickNotes(countIn, beats)])].filter(
      (note) => !this.clickBuffers.has(note) && !this.clickLoading.has(note),
    );
    if (!wanted.length) return;
    for (const note of wanted) this.clickLoading.add(note);
    // The sample module (and the codec behind it) is only loaded when a drum sound is chosen, so the plain click costs nothing.
    void import("../band/samples")
      .then(({ loadDrumSample }) =>
        Promise.all(
          wanted.map((note) =>
            loadDrumSample(note)
              .then((audio) => {
                if (this.disposed) return;
                const { ctx } = this.router.clickTarget();
                const buffer = ctx.createBuffer(audio.channels.length, audio.channels[0].length, audio.sampleRate);
                audio.channels.forEach((channel, index) => buffer.copyToChannel(channel as Float32Array<ArrayBuffer>, index));
                this.clickBuffers.set(note, buffer);
              })
              // A sample that fails to decode stays out of the cache, and its clicks use the blip.
              .catch(() => {})
              .finally(() => this.clickLoading.delete(note)),
          ),
        ),
      )
      .catch(() => wanted.forEach((note) => this.clickLoading.delete(note)));
  }

  /**
   * Hands over your own samples for the "custom" sound, or null for a slot to clear. Converted once, here, so a click never decodes.
   * A slot with no sample clicks as the blip.
   */
  setCustomClickSamples(samples: { down: PcmAudio | null; other: PcmAudio | null }): void {
    const { ctx } = this.router.clickTarget();
    const toBuffer = (audio: PcmAudio | null): AudioBuffer | undefined => {
      if (!audio || !audio.channels.length || !audio.channels[0].length) return undefined;
      const buffer = ctx.createBuffer(audio.channels.length, audio.channels[0].length, audio.sampleRate);
      audio.channels.forEach((channel, index) => buffer.copyToChannel(channel as Float32Array<ArrayBuffer>, index));
      return buffer;
    };
    this.customBuffers = { down: toBuffer(samples.down), other: toBuffer(samples.other) };
  }

  /**
   * Hands over the spoken section calls: each one's audio and the song time of the click beat it starts on. Converted once, here. A call
   * plays only while the song plays and the timeline reaches its beat, so a seek or a jump past the beat skips it. An empty list clears them.
   */
  setGuides(calls: readonly { time: number; audio: PcmAudio }[]): void {
    const { ctx } = this.router.clickTarget();
    this.guides = calls.flatMap(({ time, audio }) => {
      if (!audio.channels.length || !audio.channels[0].length || !Number.isFinite(time)) return [];
      const buffer = ctx.createBuffer(audio.channels.length, audio.channels[0].length, audio.sampleRate);
      audio.channels.forEach((channel, index) => buffer.copyToChannel(channel as Float32Array<ArrayBuffer>, index));
      return [{ time, buffer }];
    });
    if (this.playing && !this.next) {
      this.stopMetronome();
      this.startPlayingGrid();
    }
  }

  /** One section call at `when` (a main-clock time), on the click output at the metronome's volume. */
  private guide(when: number, buffer: AudioBuffer): void {
    const { ctx, bus, localTime } = this.router.clickTarget();
    const source = bufferSource(ctx);
    source.buffer = buffer;
    const gain = ctx.createGain();
    gain.gain.value = Math.max(0, Math.min(1, this.metronome.volume));
    source.connect(gain);
    gain.connect(bus);
    this.clicks.add(source);
    source.onended = () => {
      this.clicks.delete(source);
      releaseSource(source);
      gain.disconnect();
    };
    source.start(localTime(when));
  }

  /**
   * Sets who hears about each click (the MIDI click) and whether the built-in sound plays as well. With no listener every click sounds.
   * The listener is called when a click is scheduled, a little before it is due, and never at Play.
   */
  setClickListener(listener: ((click: ClickEvent) => void) | null, alsoPlay = true): void {
    this.clickListener = listener;
    this.clickAudible = listener === null || alsoPlay;
  }

  /**
   * One click at `when` (a main-clock time) on beat `beat` of the bar. Kept in `into`, so the set's owner can cancel it. The synthesised
   * sounds are oscillators and a noise burst, your own samples and the band's drums are buffer sources, and the blip is what any of the
   * samples falls back to while it is not ready.
   */
  private click(when: number, beat: number, into: Set<AudioScheduledSourceNode> = this.clicks, sound: ClickSound = this.sounds().sound): void {
    const { beats } = this.metronome;
    this.clickListener?.({ when, beat, beats, sound });
    if (!this.clickAudible) return;
    const volume = Math.max(0, Math.min(1, this.metronome.volume));
    const down = beat === 0;
    // The click may sit on its own device, with its own clock: `localTime` maps the time onto that clock.
    const { ctx, bus, localTime } = this.router.clickTarget();
    const at = localTime(when);
    const note = clickNote(sound, beat, beats);
    const buffer = sound === "custom" ? (down ? this.customBuffers.down : this.customBuffers.other) : note === null ? undefined : this.clickBuffers.get(note);
    const gain = ctx.createGain();
    // A click can be more than one source (the cowbell's two oscillators), and all of them are stopped together.
    let sources: AudioScheduledSourceNode[];
    let stopAt: number | null = null;
    if (buffer) {
      const sample = bufferSource(ctx);
      sample.buffer = buffer;
      gain.gain.setValueAtTime(volume * clickAccent(sound, beat), at);
      sources = [sample];
    } else if (sound === "cowbell" || sound === "woodblock") {
      sources = synthClick(ctx, sound, at, volume * clickAccent(sound, beat), down, gain);
      stopAt = at + SYNTH_SECONDS;
    } else {
      // The blip, which is also what a drum sound falls back to while its sample is not ready.
      const osc = ctx.createOscillator();
      osc.frequency.setValueAtTime(down ? 1500 : 1000, at);
      gain.gain.setValueAtTime(volume * (down ? 1 : 0.65), at);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.04);
      sources = [osc];
      stopAt = at + 0.05;
    }
    gain.connect(bus);
    // The gain is freed when the last of the sources has ended.
    let running = sources.length;
    for (const source of sources) {
      // The synthesised voices wire their own filters, so only a source with nothing after it is connected here.
      if (!SYNTH.has(sound)) source.connect(gain);
      into.add(source);
      source.onended = () => {
        into.delete(source);
        releaseSource(source);
        if (--running === 0) gain.disconnect();
      };
      source.start(at);
      if (stopAt !== null) source.stop(stopAt);
    }
  }

  /**
   * Listen: one bar of the metronome's (or the count-in's) sound at the metronome tempo, through the click output, without starting the
   * song. Does nothing while the song plays, where the real click is already audible. The bar is cut off by a pause or a new Listen.
   */
  async previewClicks(which: "metronome" | "countIn" = "metronome"): Promise<void> {
    if (this.playing) return;
    const { bpm, beats } = this.metronome;
    if (!beatInterval(bpm) || !Number.isInteger(beats) || beats < 1) return;
    await this.router.resume();
    silence(this.previewing);
    const sounds = this.sounds();
    const start = this.ctx.currentTime + 0.05;
    for (let beat = 0; beat < beats; beat++)
      this.click(start + beat * beatInterval(bpm), beat, this.previewing, which === "countIn" ? sounds.countIn : sounds.sound);
  }

  /** The count-in is always clicked, whatever the metronome mode: it is the lead-in the player asked for. */
  private scheduleCountIn(when: number, beats: number, interval: number): void {
    for (let beat = 0; beat < beats; beat++) this.click(when + beat * interval, beat % this.metronome.beats, this.countInClicks, this.sounds().countIn);
  }

  /**
   * Clicks on the grid along the current timeline, from where the timeline is now. Re-run by the timer, so a jump is followed. With
   * `clicks` false only the section calls play, on the beats the click would have played.
   */
  private startGrid(clicks = true): void {
    const { bpm, beats, grid } = this.metronome;
    if (!Number.isFinite(bpm) || bpm <= 0 || !Number.isInteger(beats) || beats < 1 || !this.segments.length) return;
    const firstBeat = this.firstBeat();
    const interval = 60 / bpm;
    let cursor: GridCursor = gridStart(this.segments, this.ctx.currentTime, firstBeat, interval, grid);
    const fill = () => {
      const now = this.ctx.currentTime;
      const next = gridClicks(this.segments, cursor, now, now + 0.1, firstBeat, interval, grid);
      cursor = next.cursor;
      for (const click of next.clicks) {
        if (clicks) this.click(click.when, grid ? beatInBar(grid, click.beat) : click.beat % beats);
        if (!this.playing || !this.guides.length) continue;
        const song = grid ? grid.beats[click.beat] : firstBeat + click.beat * interval;
        for (const call of this.guides) if (Math.abs(call.time - song) < GUIDE_MATCH_S) this.guide(click.when, call.buffer);
      }
    };
    fill();
    this.clickTimer = setInterval(fill, 25);
  }

  /** While the song plays: the grid follows the song's timeline, so the bar phase survives pre-roll, seeks and jumps. */
  private startPlayingGrid(): void {
    const clicks = clicksWhilePlaying(this.metronome.mode);
    if (!clicks && !this.guides.length) return;
    this.startGrid(clicks);
  }

  /** While stopped: a grid that starts now, so a rehearsal keeps time without moving the song. */
  private startRehearsal(): void {
    if (!clicksWhileStopped(this.metronome.mode)) return;
    const anchor = this.ctx.currentTime + 0.02;
    this.segments = [{ ctxStart: anchor, songStart: 0, songEnd: Infinity }];
    this.startGrid();
  }

  private stopMetronome(): void {
    if (this.clickTimer) clearInterval(this.clickTimer);
    this.clickTimer = null;
    silence(this.clicks);
  }

  /** Current RMS level (0..1) of each stem after its gain */
  levels(): Record<string, number> {
    const power: Record<string, number> = {};
    for (const name of this.names) {
      const track = this.bandTracks[name]?.track ?? name;
      power[track] ??= 0;
      if (!this.playing || this.released) continue;
      this.voice(name).analyser.getFloatTimeDomainData(this.meterBuffer);
      for (const x of this.meterBuffer) power[track] += x * x / this.meterBuffer.length;
    }
    return Object.fromEntries(Object.entries(power).map(([name, sum]) => [name, Math.sqrt(sum)]));
  }

  /** Sends the tracks and the click to the outputs in `config`. Never stops playback: a missing output falls back to the default. */
  setOutputs(config: OutputConfig): Promise<void> {
    return this.router.apply(config);
  }

  /**
   * Ends the song. The stems stop at once, unless a hand-over has left them running to their end: then they are released after that.
   * A shared engine is left open; a player that owns its engine closes it.
   */
  async dispose(): Promise<void> {
    if (this.disposed) return;
    this.disposed = true;
    this.cancelChain();
    this.playing = false;
    const tail = this.handedOver ? this.tailEnd - this.ctx.currentTime : 0;
    if (tail > 0) {
      setTimeout(() => void this.release(), tail * 1000 + 100);
      return;
    }
    await this.release();
  }

  /** Releases nodes and buffer references after the outgoing tail has ended, even while a caller still holds the disposed player. */
  private async release(): Promise<void> {
    livePlayers.delete(this.liveRef);
    this.unlisten();
    this.stopSources();
    for (const name of this.names) {
      const { gain, bandGain, pan, fade, analyser } = this.voice(name);
      bandGain?.disconnect();
      gain.disconnect();
      pan.disconnect();
      fade.disconnect();
      analyser.disconnect();
    }
    this.voices = {};
    this.released = true;
    this.clickBuffers.clear();
    this.customBuffers = {};
    this.guides = [];
    if (this.ownsEngine) await this.engine.close();
  }

  /**
   * The song's end: one source tells the end, the others end on the same sample. Attached to the leader, which a jump replaces, so
   * the watch moves with it. A source that a jump has replaced ends without this firing. After a hand-over the end is not a stop:
   * the next song is already playing, so only the caller is told.
   */
  private watchEnd(): void {
    const leader = this.voice(this.names[0]);
    const ending = leader.source!;
    ending.onended = () => {
      releaseSource(ending);
      if (!this.playing || leader.source !== ending) return;
      this.playing = false;
      if (this.next || this.handedOver) {
        this.onEnded?.();
        return;
      }
      this.stopSources();
      this.offset = this.duration;
      this.onEnded?.();
      this.startRehearsal();
    };
  }

  private stopSources() {
    if (this.bandSwitch) {
      this.commitBandSwitch();
      this.setBandVariant(this.bandMode);
    }
    this.stopMetronome();
    this.onClicksStopped?.();
    if (this.loopTimer) {
      clearInterval(this.loopTimer);
      this.loopTimer = null;
    }
    silence(this.countInClicks);
    silence(this.previewing);
    for (const name of this.names) {
      const v = this.voice(name);
      if (!v.source) continue;
      v.source.onended = null;
      v.source.stop();
      releaseSource(v.source);
      v.source = null;
    }
    if (this.exit) {
      clearTimeout(this.exit.timer);
      for (const { main, exit, resume } of this.exit.parts) {
        for (const source of [main, exit, resume]) {
          source.onended = null;
          source.stop();
          releaseSource(source);
        }
      }
      this.exit = null;
    }
    if (this.prepared) {
      clearTimeout(this.prepared.timer);
      for (const source of this.prepared.previous) {
        source.onended = null;
        source.stop();
        releaseSource(source);
      }
      // An exit bar that a jump cut and that is still sounding stops with the rest.
      for (const { main, exit, resume } of this.prepared.exit?.parts ?? []) {
        for (const source of [main, exit, resume]) {
          source.onended = null;
          source.stop();
          releaseSource(source);
        }
      }
      this.prepared = null;
    }
  }
}
