import { SessionRig } from "./session-rig";
import type { SoloMode } from "./rig-state";
import { createStore, type StoreApi } from "zustand/vanilla";
import { useStore } from "zustand";
import { type ExitBar, type RenderedBuffers, StemPlayer } from "@/song/stems/player";
import { isPlainSpeed, RenderQueue } from "@/song/audio/render-queue";
import { DEFAULT_SPEED, speedFromOptions, type SpeedSettings } from "./speed";
import { sharedPlaybackEngine } from "@/song/audio/playback-engine";
import { type HandedOverSong, useSongLibrary } from "@/song/library";
import { playableStems } from "@/song/stems/playable";
import { bandPlayback, extraKeysIn, variantTrack, type ExtrasPart, type LoadedExtras, loadExtras } from "@/song/band/extras";
import { parseBandSettings } from "@/song/band/arrangement";
import { fixedBeatGrid, parseBeatGrid, type BeatGrid } from "@/song/band/beat-grid";
import { barWindow } from "./marked-moments";
import { BAND_VARIANT_LABELS, RENDERED_VARIANTS, nextBandBar, type BandVariant } from "@/song/band/live-variants";
import { useNav } from "@/state/nav";
import { setStageBusy } from "@/state/stage-activity";
import { stageOperationActive } from "@/state/stage-operation";
import { clearResumePoint, saveResumePoint } from "./resume-point";
import { useResumeOffer } from "./resume-offer";
import { useOutputSettings } from "@/song/audio/output-settings";
import { showToast } from "@/app/notify";
import { host } from "@/host";
import type { SongSource, Stems } from "@/song/types";
import type { Cue, MidiTrigger } from "@/song/performance/chart";
import { clockPosition, setClockPosition } from "@/song/performance/playback-clock";
import { useDrill, type DrillFault } from "@/song/performance/drill";
import { getSetting, performanceKey, readOptions, readSettings } from "@/song/performance/settings";
import { playerShapeFromOptions, type SongShape } from "@/song/performance/song-shape";
import { rehearsalRanges, type RehearsalRange } from "./rehearsal-ranges";
import { prepareMidiScheduler, type SchedulerDegraded, startMidiScheduler } from "@/song/performance/midi-scheduler-client";
import { usePedalLibrary } from "./pedal-library";
import { currentRhythmAutomation, rhythmControlOverrides, type RhythmControls } from "./rhythm-automation";
import { DEFAULT_RHYTHM_LEVEL, RHYTHM_BREAK_LEAD_S, liveRhythmLevel } from "./rhythm-dynamics";
import { canStartRhythm, hasPedalRhythm } from "./rhythm-runtime";
import { PreparationHistory, preparationHistoryFor } from "./preparation-repeat";
import type { TimecodeTail } from "@/song/performance/midi-scheduler";
import { NO_TIMECODE } from "@/song/performance/timecode";
import { NO_LIVE } from "@/song/performance/sections";
import { useMidiDiagnostics } from "@/song/performance/midi-diagnostics";
import type { BleMidiConnection } from "@/bluetooth/connection";
import type { Hint, ViewHost } from "./actions";
import { defaultBindings, RemoteRouter } from "./bindings";
import {
  BLUETOOTH_PORT_ID,
  type Effect,
  type MidiOutput,
  NO_TIMING,
  type PanicContext,
  parseOptions,
  type SectionPlan,
  selectArmed,
  selectOutput,
  type SessionInputs,
  type SessionOptions,
  type SessionState,
} from "./session-core";
import { SessionDestinations } from "./session-destinations";
import { SessionOutput } from "./session-output";
import { SessionRemote } from "./session-remote";
import { SessionSections } from "./session-sections";
import { SessionPlaylist } from "./session-playlist";
import { SessionStart } from "./session-start";
import { SessionEffects } from "./session-effects";
import { observeShowSession, recordShowSong } from "./show-log-store";
export { BLUETOOTH_PORT_ID, NO_TIMING, carriedInto, selectArmed, selectOutput } from "./session-core";
export type { CarriedMidi, LateNotice, MidiOutput, SessionHost, SessionInputs, SessionOptions, SessionState, Timing } from "./session-core";


/*
 * Everything that keeps a song's MIDI cues, transport and remote input running during a performance, without React.
 * The component tree renders `state` and calls the methods; it never owns the scheduler, the arming binding or the
 * panic path. Timing-critical lifecycle code lives in `effects`, which mirror the dependency-array semantics the
 * panel used before: each effect re-runs when one of its inputs changes and its cleanup runs first.
 */

/** How often the playing song is checked for having reached its halfway point, to count it as played. */
const PLAYED_CHECK_MS = 1000;

/** A once-a-second timer that fires this much late means the computer slept (spec 217). */
export const SLEEP_GAP_MS = 5000;
/** Seconds of held audio, while a song plays, that count as the audio having stopped (spec 213). */
export const AUDIO_HELD_TICKS = 2;

const NOT_ON_SCREEN = (): Hint => "This control is not on screen.";
/** The view actions before the performance screen has supplied its own. */
const NO_VIEW: ViewHost = {
  scrollLyrics: NOT_ON_SCREEN,
  pdfOnScreen: () => false,
  fontSize: NOT_ON_SCREEN,
  toggleStage: NOT_ON_SCREEN,
  muteGroup: NOT_ON_SCREEN,
  toggleClick: NOT_ON_SCREEN,
  togglePart: NOT_ON_SCREEN,
  tap: NOT_ON_SCREEN,
};

/** The exit bars of a song's generated parts, joined by section: one bar with each part's audio on the track that part plays on. */
function exitBarsOf(extras: Partial<Record<ExtrasPart, LoadedExtras>>, variants: boolean): Record<string, ExitBar> {
  const bars: Record<string, ExitBar> = {};
  const add = (name: string, exits: LoadedExtras["extras"]["exits"]) => {
    for (const [id, exit] of Object.entries(exits)) {
      const bar = (bars[id] ??= { from: exit.from, to: exit.to, tracks: {} });
      if (Math.abs(bar.from - exit.from) < 1e-3 && Math.abs(bar.to - exit.to) < 1e-3) bar.tracks[name] = exit.audio;
    }
  };
  for (const loaded of Object.values(extras)) {
    add(loaded.track, loaded.extras.exits);
    if (!variants || !loaded.extras.variants?.soft || !loaded.extras.variants.lift) continue;
    for (const variant of RENDERED_VARIANTS) add(variantTrack(loaded.track, variant), loaded.extras.variants[variant]!.exits);
  }
  return bars;
}

/**
 * Whether the app has moved off Performance. A remount on the same screen is not leaving. Only the panel's teardown asks this, and a
 * switch to another Song tab keeps the panel mounted, so it does not pause the set.
 */
export function leftPerformance(): boolean {
  const nav = useNav.getState();
  return nav.screen !== "song" || nav.param !== "performance";
}

export class PerformanceSession {
  readonly store: StoreApi<SessionState>;
  private readonly rigPart = new SessionRig(this);
  private readonly outputPart = new SessionOutput(this);
  private readonly remotePart = new SessionRemote(this);
  private readonly sectionsPart = new SessionSections(this);
  private readonly playlistPart = new SessionPlaylist(this);
  private readonly startPart = new SessionStart(this);
  private readonly effectsPart = new SessionEffects(this);
  /** Where the song was before a rehearsal range, and the output that was armed then. */
  private rehearsalReturn = 0;
  private rehearsalArmed: MidiOutput | null = null;
  private effects: Effect[];
  /** Stage mode: seeking is refused however it is requested. */
  locked = false;
  /**
   * Whether the performance screen is on screen. Another Song tab hides it without stopping anything; while hidden, a key runs only the
   * transport and song actions, and any other key is left to the visible tab. MIDI and Bluetooth messages are not changed by this.
   */
  shown = true;
  private bound = false;
  flushing = false;
  private dirty = false;
  batchDepth = 0;
  unloadCurrentSong: (() => void) | null = null;
  private unsubscribe: (() => void) | null = null;
  private unsubscribeResume: (() => void) | null = null;
  private unsubscribeMainLost: (() => void) | null = null;
  private unsubscribeSuspend: (() => void) | null = null;
  private sleepWatch: ReturnType<typeof setInterval> | undefined;
  private unsubscribeMainBack: (() => void) | null = null;
  private unsubscribeShow: (() => void) | null = null;
  /** Set when the remembered system port was lost while armed. Its return re-acquires it, since the object from before is not trusted. */
  portLost = false;
  /**
   * The song and output its load triggers last went to (spec 215). An output that comes back is not a new load, so they go out again only
   * for another song, another output, or when the performer turns Send cues on.
   */
  loadSent: { player: StemPlayer; output: string } | null = null;
  /** Song time the performer chose to send from after a reconnect: the scheduler that starts there sends no chase of earlier cues. */
  chaseSkipAt: number | null = null;
  /** The named MIDI outputs besides the main one (spec 229). */
  readonly destinations = new SessionDestinations(this);
  /** Starts of this song, the song time the last one began at, and whether it was a Play rather than a loop pass, for the named outputs. */
  starts = 0;
  startedFrom: number | null = null;
  playCommands = true;
  scheduler: ReturnType<typeof startMidiScheduler> | null = null;
  prepared: ReturnType<typeof prepareMidiScheduler> | null = null;
  readyWorker: Worker | null = null;
  playRequest = 0;
  playPending = false;
  startTempo: number[][] | null = null;
  preparationHistory = new PreparationHistory();
  readySetup: { player: StemPlayer; output: MidiOutput; key: string; opening: { position: number; messages: number[][] } } | null = null;
  openingPrepared: { position: number; messages: number[][] } | undefined;
  startPosition: number | null = null;
  /** The count-in before the audio of the current start, in ms. The start tempo is due at its beginning. */
  countInMs = 0;
  /** Epoch ms when the audio of a delayed start begins. Set only while a chase leads the audio; the transport byte goes out then. */
  transportAt: number | null = null;
  previousBluetooth: BleMidiConnection | null;
  section: SectionPlan | null = null;
  /** The next playlist song, once it has been started on this song's clock */
  chained: HandedOverSong | null = null;
  /** The outgoing song's quarter frames up to its join, for the next scheduler this session starts. Consumed once. */
  incomingTail: TimecodeTail | null = null;
  /** Whether the playing song has been counted as played. Counted once per song, at its halfway point. */
  playedRecorded = false;
  private playedTimer: ReturnType<typeof setInterval> | null = null;
  /** The id of the song being handed over to, from the moment the library moves on until the session that takes it over is set up */
  handingOver: string | null = null;
  /** Set when a hand-over starts this session's song on a set that is already running: the set's Start went out with its first song */
  joining = false;
  /** Set while a song that ends hands the set on to the next song: the set goes on, so the outgoing song sends no transport Stop */
  endingIntoSet = false;
  /** The output a transport Stop was last sent to, until a Start or Continue goes out. One stop sends one Stop, however many cleanups run. */
  stoppedOn: MidiOutput | undefined;
  /** Set while a song that missed its loop pass restarts from its start. The restart is a loop pass, so it sends no play trigger. */
  restartingLoop = false;
  /** The stems at 100%, which every render is made from */
  baseStems: Stems | null = null;
  manualClock: boolean;
  private rigClock: boolean | undefined;
  private bandGrid: BeatGrid | null = null;
  private bandFirstBeat = 0;
  private bandReturnAtSection = false;
  private bandLastPosition = 0;
  private bandAutoReturn = false;
  private liveRhythmChangeAt: number | null = null;
  private liveRhythmBreakAt: number | null = null;
  private liveRhythmLevelAt: number | null = null;
  /** The drummer's count and a vamp's exit bars of the loaded song's generated parts (band/extras.ts). Empty for a song without them. */
  bandExtras: Partial<Record<ExtrasPart, LoadedExtras>> = {};
  /** Whether the loaded song's settings ask for the drummer's count. A count rendered earlier is not played once the setting is off. */
  drummerCounts = false;
  /** The exit bar of each vamp of the loaded song, by section id: its audio for each generated track that has one (band/vamp.ts). */
  exitBars: Record<string, ExitBar> = {};
  /** A loop release that came too late for its pass to be the last: the section loops once more, then the release is taken. A section id. */
  pendingRelease: string | null = null;
  /** The settings key of the song loaded, under which its speed is stored */
  songSettingsKey = "";
  speedPreparation: Promise<void> | null = null;
  renders = new RenderQueue();
  /** Counts speed requests, so a render that a newer request has overtaken is dropped */
  renderRequest = 0;
  /** A built render waiting for the next beat of the song that is playing */
  pendingRender: RenderedBuffers | null = null;
  /** A render swap that is on its way: the song time it takes effect at, and the audio time, which is also the MIDI jump */
  renderSwap: { at: number; ctxAt: number; rate: number } | null = null;
  /** The `{midi@play}` messages of the start that the next scheduler sends. Cleared by any scheduler run, so a start sends them once. */
  startPlay: number[][] | null = null;
  /** The library id of the song loaded, when it is saved. A song trigger for this song does nothing. */
  loadedSongId: string | undefined;
  /** The settings key of the song loaded, saved or not. A marked moment is kept under it (spec 236). */
  loadedSongKey: string | undefined;
  /** Set when a MIDI trigger asked for the loaded song to start: it starts once its player is ready and the library is idle */
  autoplayPending = false;
  /** Decides what each incoming MIDI message and key press runs, and recognises our own output coming back */
  readonly remote = new RemoteRouter();
  /** The view actions, which the performance screen supplies (see `setView`) */
  view: ViewHost = NO_VIEW;

  constructor(options: SessionOptions) {
    const { initial, carried } = options;
    this.manualClock = options.initialClock;
    const bluetooth = initial.bluetooth;
    // An empty carried id means nothing was carried, so the saved choice still applies to a song loaded by hand.
    const portId =
      carried?.portId || (initial.savedOutput?.transport === "system" ? initial.savedOutput.id : bluetooth?.state === "connected" ? bluetooth.id : "");
    const access = carried?.access ?? null;
    const first = selectOutput({ portId, bluetooth, access });
    this.previousBluetooth = bluetooth;
    this.store = createStore<SessionState>(() => ({
      player: null,
      playing: false,
      bandVariant: "normal",
      rigState: {},
      soloActive: false,
      pendingBandVariant: null,
      bandVariantLog: [],
      access,
      portId,
      inputId: carried?.inputId || (initial.savedInput?.transport === "bluetooth" ? BLUETOOTH_PORT_ID : ""),
      armedOutput: carried?.armed && carried.output === first && first?.state === "connected" ? first : null,
      armedByPreference: false,
      clock: options.initialClock,
      clockGrid: null,
      midiStatus: "",
      error: "",
      lateNotice: null,
      mainLost: null,
      slept: null,
      reconnected: null,
      routedCues: [],
      destinations: [],
      portsVersion: 0,
      rhythmTempo: null,
      rhythmRestart: false,
      preparationSettings: null,
      preparing: null,
      preparationPlan: null,
      pedalsReady: false,
      preparationOnceUsed: 0,
      lastTempo: null,
      timing: NO_TIMING,
      starting: false,
      sections: [],
      sectionLive: NO_LIVE,
      rehearsal: false,
      sectionNext: null,
      speed: DEFAULT_SPEED,
      rendering: null,
      bindings: defaultBindings(),
      timecode: NO_TIMECODE,
      ...initial,
    }));
    this.effects = this.effectsPart.createEffects();
    // The preference arms a new session for its remembered output, when that output is connected.
    if (!this.state.armedOutput && !this.armRemembered() && portId !== BLUETOOTH_PORT_ID && this.rememberedFor(portId) && access) this.portLost = true;
  }

  get state(): SessionState {
    return this.store.getState();
  }

  /**
   * The range from two bars before a song time to two bars after it, in source-song seconds, on the loaded song's beat grid (or its
   * tempo when it has none). Null with no song loaded or no bars to count (spec 236).
   */
  barWindowAt(at: number): { start: number; end: number } | null {
    const { player, bpm, timing } = this.state;
    if (!player) return null;
    const grid = this.bandGrid ?? fixedBeatGrid(bpm || 120, this.bandFirstBeat, timing.beatsPerBar, player.length);
    return barWindow(grid, at, player.length);
  }

  /** The audio engine's position, for callers that need it outside of rendering. */
  get position(): number {
    return this.state.player?.position ?? 0;
  }

  get output(): MidiOutput | undefined {
    return selectOutput(this.state);
  }

  get armed(): boolean {
    return selectArmed(this.state);
  }

  // ---- lifecycle -----------------------------------------------------------------------------------------------

  /**
   * Creates the audio player for the song, or takes over the next playlist song that is already playing on this clock. Returns the
   * cleanup, which leaves the playlist running if the source is merely replaced.
   */
  loadSong(source: SongSource | null, stems: Stems | null): () => void {
    const handover = this.playlistPart.claimHandover(source);
    if (!source) return () => {};
    this.preparationHistory = preparationHistoryFor(source.audio);
    this.set({ preparationOnceUsed: this.preparationHistory.size });
    this.loadedSongId = source.libraryId;
    this.loadedSongKey = performanceKey(source);
    recordShowSong(source.libraryId);
    this.playedRecorded = false;
    this.autoplayPending = useSongLibrary.getState().takeAutoplay(source.libraryId);
    const options = getSetting(performanceKey(source), ":options");
    const shape = playerShapeFromOptions(options);
    const speed = speedFromOptions(options);
    const saved = parseOptions(options);
    const band = parseBandSettings(saved.band);
    this.bandExtras = loadExtras(saved, stems);
    const playback = bandPlayback(playableStems(stems, source.audio, extraKeysIn(saved)), saved, this.bandExtras, band.liveVariants === true);
    this.baseStems = playback.stems;
    this.bandGrid = parseBeatGrid(saved.beatGrid);
    this.bandFirstBeat = typeof saved.firstBeat === "number" && Number.isFinite(saved.firstBeat) ? Math.max(0, saved.firstBeat) : 0;
    this.bandReturnAtSection = band.variantReturn === "section";
    this.bandAutoReturn = false;
    this.bandLastPosition = 0;
    this.rigPart.newSong();
    this.liveRhythmChangeAt = null;
    this.liveRhythmBreakAt = null;
    this.liveRhythmLevelAt = null;
    this.set({ bandVariant: "normal", pendingBandVariant: null, bandVariantLog: [] });
    this.drummerCounts = band.countIn.bars > 0;
    this.exitBars = exitBarsOf(this.bandExtras, band.liveVariants === true);
    this.pendingRelease = null;
    this.songSettingsKey = performanceKey(source);
    this.renders.clear();
    this.pendingRender = null;
    this.renderSwap = null;
    const player = handover?.player ?? new StemPlayer(this.baseStems, sharedPlaybackEngine(), shape, "now", 1, { sharePcm: true, bandTracks: playback.tracks });
    // The song is now the playing entry, so its end behaviour is the entry's override, when it has one.
    player.setEndBehaviour(this.behaviourOf(player));
    const stopWiring = this.wirePlayer(player, source);
    if (handover) {
      this.playlistPart.startHandover(handover);
      // Playback carries on: the song is already running, so the transport goes on as it was.
      this.batch(() => this.set({ player, playing: true, speed }));
    } else {
      this.batch(() => {
        this.set({ player, playing: false, speed, rhythmRestart: false });
        setClockPosition(0);
      });
      // A song saved at another speed is rendered now. It plays at 100% until its render is in place.
      this.speedPreparation = !isPlainSpeed(speed) ? this.sectionsPart.renderSpeed(speed) : null;
    }
    this.playedTimer = setInterval(this.playlistPart.checkPlayed, PLAYED_CHECK_MS);
    const id = source.libraryId;
    let unloaded = false;
    const unload = () => {
      if (unloaded) return;
      unloaded = true;
      if (this.unloadCurrentSong === unload) this.unloadCurrentSong = null;
      this.dropChained();
      if (this.playedTimer) clearInterval(this.playedTimer);
      this.playedTimer = null;
      stopWiring();
      // A hand-over keeps the worker, which the next song's scheduler is about to use.
      if (this.handingOver === null) {
        this.cancelPendingStart();
        this.terminateWorker();
      }
      void player.dispose();
      // React callbacks and a consumed handover can outlive this song. They may keep the session object, but must not keep its audio.
      if (this.state.player === player) {
        this.view = NO_VIEW;
        this.baseStems = null;
        this.bandExtras = {};
        this.exitBars = {};
        this.renders.clear();
        this.renderRequest++;
        this.pendingRender = null;
        this.renderSwap = null;
        this.speedPreparation = null;
        this.rigPart.newSong();
        this.set({ player: null, playing: false, rendering: null });
      }
      // Leaving Performance pauses the set. Checked later, so that a remount on the same screen (StrictMode's re-run, an advance) is not
      // taken for leaving: the screen is still Performance, and the set is still on this song or has moved on.
      setTimeout(() => {
        const library = useSongLibrary.getState();
        if (!leftPerformance()) return;
        if (library.playlistPlaying && library.queue[library.position] === id) library.pausePlaylist();
        // Leaving the screen stopped the music, so there is nothing to resume after a crash. A resume still on offer keeps its point.
        if (!useResumeOffer.getState().point) clearResumePoint();
      }, 0);
    };
    this.unloadCurrentSong = unload;
    return unload;
  }

  /** Connects a song's player to the outputs and to the session. Returns the function that disconnects it. */
  wirePlayer(player: StemPlayer, source: SongSource): () => void {
    player.onOutputWarning = (message) => showToast({ tone: "fault", title: "Audio output changed", body: message });
    // Outputs are applied now, and again whenever the saved outputs change. Playback keeps going through either.
    const applyOutputs = () => void player.setOutputs(useOutputSettings.getState().config);
    applyOutputs();
    const stopOutputs = useOutputSettings.subscribe((state, previous) => {
      if (state.config !== previous.config) applyOutputs();
    });
    // The player wraps a looping song on its own, so the scheduler is told the way it is for a section jump: a planned jump at the wrap.
    player.onLoopScheduled = ({ to, at, when }) => {
      if (this.state.player !== player || this.section || this.renderSwap) return;
      this.section = {
        kind: "jump",
        ctxAt: when,
        before: this.state.sectionLive,
        sections: this.sectionsPart.playableSections,
        schedule: { cap: at, jump: { at: this.clockOf(when), position: to } },
      };
      this.sendPlan();
    };
    player.onEnded = () => {
      // A song the session has let go of has nothing left to say to it.
      if (this.state.player !== player) return;
      // A song that has handed over was ended by its hand-over, which sent its end and stop triggers.
      if (this.handingOver !== null) return;
      // The next song is already playing on this clock, so the hand-over is taken now rather than at its start.
      if (this.chained) {
        this.playlistPart.handOver();
        return;
      }
      // A looping song reaches its end only if its loop pass was missed. It then starts again from its trimmed start.
      if (this.behaviourOf(player) === "loop") {
        this.set({ playing: false });
        setClockPosition(player.start);
        this.restartingLoop = true;
        void player.seek(player.start).then(() => this.play());
        return;
      }
      this.batch(() => {
        // The song has reached its end, so its end and stop triggers go out before the playlist moves on. They are held until the effects
        // of this batch, which clear the output, have run.
        if (this.state.playing) {
          this.sendTriggers("end");
          this.sendTriggers("stop");
        }
        if (player.liveBandAvailable) player.setBandVariant("normal");
        this.set({ playing: false, bandVariant: "normal", pendingBandVariant: null });
        setClockPosition(player.duration);
        const library = useSongLibrary.getState();
        // A song set to stop the playlist ends it here, so the next song does not start on its own.
        if (this.behaviourOf(player) === "stop") {
          library.pausePlaylist();
          return;
        }
        if (library.playlistPlaying && library.queue[library.position] === source.libraryId) {
          // The effects run when the batch ends, so the flag is read by the transport cleanup below before it is cleared.
          this.endingIntoSet = true;
          void library.advancePlaylist();
        }
      });
      this.endingIntoSet = false;
    };
    return stopOutputs;
  }

  /** Whether a song this session handed over is still waiting in the library for the next session to take it up. */
  get passing() {
    return this.playlistPart.passing;
  }

  /** Starts the effects. Safe to call again after `dispose()`. */
  bind() {
    this.bound = true;
    this.destinations.bind();
    this.unsubscribe = this.store.subscribe(() => this.flush());
    this.unsubscribeShow = observeShowSession(this.store);
    this.unsubscribeResume = host.song.onSystemResume?.(this.systemResumed) ?? null;
    this.unsubscribeSuspend = host.song.onSystemSuspend?.(this.systemSuspended) ?? null;
    this.watchForSleep();
    this.unsubscribeMainLost = sharedPlaybackEngine().onMainLost(this.mainOutputLost);
    this.unsubscribeMainBack = useOutputSettings.subscribe((state) => {
      if (this.state.mainLost && state.activeRoute && !state.activeRoute.mainFallback) this.set({ mainLost: null });
    });
    this.flush();
    // A USB output is only reachable once system MIDI is open, so a remembered Send cues for it opens it, and opening arms it.
    const { savedOutput, access } = this.state;
    const main = savedOutput?.transport === "system" && this.rememberedFor(savedOutput.id);
    if (!access && (main || this.destinations.wantsMidi) && typeof navigator.requestMIDIAccess === "function") void this.openMidi();
  }

  /** Runs every effect cleanup, which stops the scheduler and sends the final panic. */
  dispose() {
    if (this.playPending) this.cancelPendingStart();
    this.dropSectionPlan();
    this.dropChained();
    setStageBusy(false, this);
    this.unsubscribe?.();
    this.unsubscribe = null;
    this.unsubscribeResume?.();
    this.unsubscribeResume = null;
    this.unsubscribeSuspend?.();
    this.unsubscribeSuspend = null;
    clearInterval(this.sleepWatch);
    this.sleepWatch = undefined;
    this.unsubscribeMainLost?.();
    this.unsubscribeMainLost = null;
    this.unsubscribeMainBack?.();
    this.unsubscribeMainBack = null;
    this.unsubscribeShow?.();
    this.unsubscribeShow = null;
    for (const effect of this.effects) {
      effect.cleanup?.();
      effect.cleanup = undefined;
      effect.last = undefined;
    }
    this.bound = false;
    this.destinations.unbind();
    this.view = NO_VIEW;
  }

  /** Pushes values owned by other stores. Only changed values cause effects to re-run. */
  update(inputs: Partial<SessionInputs>) {
    const changed = (Object.keys(inputs) as (keyof SessionInputs)[]).some((key) => !Object.is(this.state[key], inputs[key]));
    if (changed) {
      if (
        this.playPending &&
        this.state.preparing &&
        ((inputs.cues !== undefined && inputs.cues !== this.state.cues) ||
          (inputs.bpm !== undefined && inputs.bpm !== this.state.bpm) ||
          (inputs.clockGrid !== undefined && inputs.clockGrid !== this.state.clockGrid) ||
          (inputs.rhythmTempo !== undefined && inputs.rhythmTempo !== this.state.rhythmTempo) ||
          (inputs.preparationSettings !== undefined && JSON.stringify(inputs.preparationSettings) !== JSON.stringify(this.state.preparationSettings)) ||
          (inputs.timecode !== undefined && JSON.stringify(inputs.timecode) !== JSON.stringify(this.state.timecode)) ||
          (inputs.tempoOnStart !== undefined && inputs.tempoOnStart !== this.state.tempoOnStart) ||
          (inputs.tempoChannel !== undefined && inputs.tempoChannel !== this.state.tempoChannel) ||
          (inputs.timing !== undefined && JSON.stringify(inputs.timing) !== JSON.stringify(this.state.timing)))
      ) {
        this.pause();
        this.fail("Song setup changed during preparation. Press Play again to prepare the updated commands.");
      }
      if (
        this.state.playing &&
        hasPedalRhythm(this.state.cues) &&
        ((inputs.cues !== undefined && inputs.cues !== this.state.cues) || (inputs.rhythmTempo !== undefined && inputs.rhythmTempo !== this.state.rhythmTempo))
      ) {
        this.pause();
        this.set({ rhythmRestart: true });
      }
      this.set(inputs);
    }
  }

  // ---- triggers ------------------------------------------------------------------------------------------------

  /**
   * The cues the scheduler and the state chase use: the chart's cues, with each section cue turned into timed cues at the start of the sections
   * it names. The same array while neither the cues nor the sections change, and the chart's own array when it has no section cues, so a chart
   * without them behaves exactly as before.
   */
  playCues(s: Pick<SessionState, "cues" | "sections">) {
    return this.outputPart.playCues(s);
  }

  /** What the song's On load commands set, for the chase, and what of it still stands on the pedals. */
  loadState(s: Pick<SessionState, "cues">) {
    return this.outputPart.loadState(s);
  }

  /** The messages of the song's triggers of one kind, in chart order. */
  triggerBytes(kind: MidiTrigger) {
    return this.outputPart.triggerBytes(kind);
  }

  /**
   * Sends the song's `{midi@…}` messages of one kind, once each. Nothing is sent unless the session is armed, and a failed send is reported
   * rather than thrown, because a trigger must never stop the transport.
   *
   * A stop or end is sent only after the batch that caused it has run its effects. That stop clears the output, and the transport's cleanup
   * clears it again, which would drop a message still waiting in a Bluetooth buffer. So while a batch is open or its effects are running,
   * these messages are held and sent by `flush`, once the effects are done.
   */
  sendTriggers(kind: MidiTrigger, cues?: Cue[]) {
    return this.outputPart.sendTriggers(kind, cues);
  }

  // ---- state helpers -------------------------------------------------------------------------------------------

  /** Readiness describes what we sent on this connection, never a hardware acknowledgement. */
  invalidatePreparation = () => this.startPart.invalidatePreparation();

  /** Explicitly allows once commands again. It sends nothing until the next Prepare or Play. */
  resetPreparationCommands = () => this.startPart.resetPreparationCommands();

  set(patch: Partial<SessionState>) {
    if (this.readySetup && (!this.startPart.readyFor({ ...this.state, ...patch }) || patch.playing)) {
      this.readySetup = null;
      if (!patch.playing) this.openingPrepared = undefined;
      patch = { ...patch, pedalsReady: false };
    }
    this.store.setState(patch);
  }

  /** Several state changes made together run the effects once afterwards, as one render did. */
  batch<T>(fn: () => T): T {
    this.batchDepth++;
    try {
      return fn();
    } finally {
      this.batchDepth--;
      this.flush();
    }
  }

  private flush() {
    if (this.batchDepth > 0) return;
    if (!this.bound) {
      this.outputPart.sendHeldTriggers();
      return;
    }
    if (this.flushing) {
      this.dirty = true;
      return;
    }
    this.flushing = true;
    try {
      do {
        this.dirty = false;
        for (const effect of this.effects) {
          const deps = effect.deps(this.state);
          if (effect.last && deps.every((value, i) => Object.is(value, effect.last?.[i]))) continue;
          effect.cleanup?.();
          effect.last = deps;
          try {
            effect.cleanup = effect.run(this.state);
          } catch (e) {
            // An effect must never surface as a failed Play; report it and keep the others running.
            useMidiDiagnostics.getState().fault(String(e));
            this.fail(e);
          }
        }
      } while (this.dirty);
    } finally {
      this.flushing = false;
    }
    this.outputPart.sendHeldTriggers();
  }

  context() {
    return this.outputPart.context();
  }

  terminateWorker() {
    this.readyWorker?.terminate();
    this.readyWorker = null;
  }

  fail = (e: unknown) => this.set({ error: e instanceof Error ? e.message : String(e) });

  setMidiStatus = (midiStatus: string) => this.set({ midiStatus });
  setClock = (clock: boolean) => {
    this.manualClock = clock;
    this.set({ clock: this.rigClock ?? clock });
  };
  setRigClock = (clock: boolean | undefined) => {
    if (this.rigClock === clock) return;
    this.rigClock = clock;
    this.set({ clock: clock ?? this.manualClock });
  };
  setPortId = (portId: string) => {
    if (portId !== this.state.portId && (hasPedalRhythm(this.state.cues) || this.state.preparing)) this.pause();
    this.set({ portId });
  };
  setInputId = (inputId: string) => this.set({ inputId });
  setAccess = (access: MIDIAccess | null) => this.set({ access });
  /** Arms or disarms this session only. Faults and output changes use it, so they leave the remembered preference alone. */
  setArmed = (value: boolean) => this.outputPart.setArmed(value);

  /** The Send cues choice: arms or disarms, and remembers it for the selected output so later songs and sessions follow. */
  sendCues = (on: boolean) => {
    if (on && this.state.rehearsal) return;
    if (!on) this.rehearsalArmed = null;
    this.outputPart.sendCues(on);
  };

  /** The explicit stop: disarms and turns the remembered preference off. */
  disarm = () => {
    this.rehearsalArmed = null;
    this.outputPart.disarm();
  };

  enterRehearsal = async (range: RehearsalRange): Promise<boolean> => {
    const { player, playing, starting, playlistPlaying, rehearsal } = this.state;
    if (!player || playing || starting || playlistPlaying || rehearsal || this.locked) return false;
    if (!rehearsalRanges([range], player.length).length) return false;
    // Hold cues off for this rehearsal only. The remembered Send cues choice stays as it is, so the show starts armed as before.
    this.rehearsalArmed = this.state.armedOutput;
    if (this.rehearsalArmed) this.outputPart.setArmed(false);
    this.rehearsalReturn = player.position;
    player.setShape({ trimStart: range.start, trimEnd: range.end, endBehaviour: "loop" });
    this.set({ rehearsal: true });
    await player.seek(range.start);
    setClockPosition(player.position);
    return true;
  };

  exitRehearsal = async (shape: SongShape): Promise<void> => {
    const { player, rehearsal } = this.state;
    if (!player || !rehearsal) return;
    this.pause();
    player.setShape(shape);
    const { queueOverrides, position } = useSongLibrary.getState();
    player.setEndBehaviour(queueOverrides[position]?.endBehaviour ?? player.behaviour);
    await player.seek(this.rehearsalReturn);
    setClockPosition(player.position);
    this.set({ rehearsal: false });
    const armed = this.rehearsalArmed;
    this.rehearsalArmed = null;
    // Leaving the rehearsal is a return to the song, so its load triggers go out again as they did when it was entered.
    this.loadSent = null;
    if (armed && armed === this.output && armed.state === "connected") this.outputPart.setArmed(true);
    else this.outputPart.armRemembered();
  };

  /** Whether the Send cues preference was turned on for this port. */
  rememberedFor(portId: string) {
    return this.outputPart.rememberedFor(portId);
  }

  /** Arms the selected output when the preference is on for it and it is connected. Returns whether it armed. */
  armRemembered() {
    return this.outputPart.armRemembered();
  }

  /** Whether a song is playing, about to start, or paused part-way through. */
  /** No cue goes out now, whatever the performer has switched on: the song is rehearsed on its own, or the computer slept. */
  get cuesHeld(): boolean {
    return !!this.state.rehearsal || !!this.state.slept;
  }

  songUnderWay() {
    return this.outputPart.songUnderWay();
  }

  /** The output Send cues was on for came back. Arms it only when no song is under way and it is the same device (spec 215). */
  rearmAfterReconnect(device: string, reconnect: { sameDevice: boolean; midSong: boolean }) {
    return this.outputPart.rearmAfterReconnect(device, reconnect);
  }

  /** After a mid-song reconnect: arm again, sending from the next cue with no recall of the patch or the triggers before it. */
  sendCuesAfterReconnect = () => this.outputPart.sendCuesAfterReconnect();

  /** After a mid-song reconnect: leave cues off and put the notice away. Send cues still turns them on. */
  keepCuesOffAfterReconnect = () => {
    if (this.state.reconnected) this.set({ reconnected: null });
  };

  /** Invalidates the pending start (if any) so it does nothing when it resumes. */
  cancelPendingStart() {
    return this.startPart.cancelPendingStart();
  }

  /** Cancels a start that is still waiting (the start delay, or a worker). A second Play press does this. Once audio has begun it does nothing. */
  cancelStart = () => this.startPart.cancelStart();

  /** Stops the scheduler and releases anything this session started. A second call for one stop does nothing. */
  panic = (context?: PanicContext) => this.outputPart.panic(context);

  sendPerformance = (bytes: number[], timestamp?: number, label?: string) => this.outputPart.sendPerformance(bytes, timestamp, label);

  /** Disarms because the output can no longer take messages. Armed cues are never dropped without a visible fault. */
  deadOutput(message: string) {
    return this.outputPart.deadOutput(message);
  }

  degraded = (event: SchedulerDegraded) => this.outputPart.degraded(event);

  /** Hardware checks restore their temporary tempo before the transport can start. */
  registerRhythmTestCleanup(cleanup: () => void) {
    return this.startPart.registerRhythmTestCleanup(cleanup);
  }

  // ---- transport -----------------------------------------------------------------------------------------------

  pause = () => {
    this.batch(() => {
      const { player } = this.state;
      const wasRunning = player?.isPlaying || this.playPending;
      // A stop trigger belongs to a start whose play trigger was sent, so a pause during a count-in sends none.
      const wasPlaying = this.state.playing;
      this.cancelPendingStart();
      this.dropSectionPlan();
      this.dropChained();
      if (this.renderSwap) {
        this.renderSwap = null;
        this.sendPlan();
      }
      player?.pause();
      this.sectionsPart.applyPendingRender();
      this.liveRhythmChangeAt = null;
      this.liveRhythmBreakAt = null;
      this.liveRhythmLevelAt = null;
      this.set({ playing: false, pendingBandVariant: null });
      // A pedal/THRU path can echo our Stop back into the selected input.
      // Repeated Stop while already stopped must not transmit another Stop.
      if (wasRunning) this.panic();
      if (wasPlaying) this.sendTriggers("stop");
      if (wasPlaying && hasPedalRhythm(this.state.cues)) this.set({ rhythmRestart: true });
      if (this.state.playlistPlaying) useSongLibrary.getState().pausePlaylist();
    });
  };

  /**
   * The computer is about to sleep (spec 217). A song that plays or is about to start pauses now, so the wake finds it paused and
   * silent; the performer then continues or starts from the top. A stopped song only remembers nothing: waking it changes nothing.
   */
  systemSuspended = () => this.pauseForRecovery();

  /**
   * The computer stayed awake but its audio stopped mid-song (spec 213): the audio context was held by the system, a device change or a
   * driver reset, so the song went silent and its clock stood still. It is handled like a sleep: the song pauses where it was, cues go
   * off, and the performer chooses how to go on. Nothing resumes the audio by itself.
   */
  audioStopped = () => this.pauseForRecovery("audio");

  private pauseForRecovery(cause?: "audio") {
    if (this.state.slept) return;
    if (!this.state.playing && !this.state.starting && !this.playPending) return;
    const cuesWereOn = !!this.state.armedOutput;
    const position = this.state.player?.position ?? 0;
    const pedalDrums = hasPedalRhythm(this.state.cues);
    this.pause();
    this.batch(() => {
      // Cues go off with the sleep: the ports from before are stale, and a wake must not send a recall or a start unasked.
      if (cuesWereOn) this.outputPart.setArmed(false);
      this.destinations.hold();
      this.set({ slept: { position, cuesWereOn, pedalDrums, ...(cause ? { cause } : {}) } });
    });
  }

  /** The computer woke. MIDI is opened again; a song paused by the sleep stays paused, and its cues stay off. */
  systemResumed = () => {
    this.outputPart.resumeMidi();
  };

  /**
   * Some systems wake without a sleep notice, or the notice comes too late. A timer that fires far later than it should means the
   * computer was asleep (or frozen), so it is handled as a sleep and a wake. The longest gap a busy renderer reaches is about a second.
   */
  private watchForSleep() {
    clearInterval(this.sleepWatch);
    let last = Date.now();
    let heldTicks = 0;
    this.sleepWatch = setInterval(() => {
      const now = Date.now();
      const gap = now - last;
      last = now;
      // Audio held while the song plays: two ticks in a row, so the moment Play waits for the context to start is never taken for it.
      const held = this.state.playing && !this.state.slept && this.state.player?.isPlaying && this.state.player.audioRunning === false;
      heldTicks = held ? heldTicks + 1 : 0;
      if (gap < SLEEP_GAP_MS) {
        if (heldTicks >= AUDIO_HELD_TICKS) {
          heldTicks = 0;
          this.audioStopped();
        }
        return;
      }
      heldTicks = 0;
      if (!this.state.playing && !this.state.starting && !this.playPending) return;
      this.systemSuspended();
      this.systemResumed();
    }, 1000);
  }

  /** After a sleep: carry on from where the song paused. Cues stay as they are; Send cues arms them again. */
  continueAfterSleep = () => {
    if (!this.state.slept) return;
    this.set({ slept: null });
    this.startPlayback();
  };

  /**
   * After a sleep: go back to the start of the song, stopped, so Play starts it with its count-in and opening cues. Stage mode locks
   * seeking against a slip, but this is the performer's answer to a stopped song, and for RC-10R drums the only way on, so it moves there too.
   */
  restartAfterSleep = async () => {
    if (!this.state.slept) return;
    this.set({ slept: null });
    await this.moveTo(this.state.player?.start ?? 0);
  };

  /** Leaves the song paused where it is and puts the sleep notice away. */
  dismissSleep = () => {
    if (this.state.slept) this.set({ slept: null });
  };

  /**
   * The saved Main output (the PA feed) went away. A song that is playing or about to start pauses, so the set never jumps onto the
   * computer's own speakers unasked; the performer can carry on there with one tap (`continueOnFallback`) or plug the device back in.
   */
  mainOutputLost = (device: string) => {
    if (!this.state.playing && !this.state.starting && !this.playPending) return;
    this.pause();
    this.set({ mainLost: device });
  };

  /**
   * Stages one show-day fault through the same handling the real event uses (spec 204). Refused unless drill mode is on. Returns
   * whether it ran.
   */
  stageFault = (fault: DrillFault): boolean => {
    if (!useDrill.getState().on) return false;
    if (fault === "main") {
      const main = useOutputSettings.getState().activeRoute?.main.replace(/ · \d+\/\d+$/, "");
      this.mainOutputLost(main && main !== "Unverified" ? main : "Main output");
    } else if (fault === "midi") {
      if (!this.state.armedOutput) return false;
      useMidiDiagnostics.getState().fault("System MIDI output disconnected. Cues disarmed. (drill)");
      this.portLost = true;
      this.outputPart.setArmed(false);
      setTimeout(() => {
        if (useDrill.getState().on) void this.openMidi();
      }, 3000);
    } else if (fault === "sleep") {
      this.systemSuspended();
      this.systemResumed();
    } else {
      this.set({ lateNotice: { at: Date.now(), position: clockPosition(), dropped: 3, resynced: true } });
    }
    return true;
  };

  /** Carries on after a lost Main output, on whatever output stands in for it now. */
  continueOnFallback = () => {
    this.set({ mainLost: null });
    this.startPlayback();
  };

  /** Prepare the pedals and stop at Ready, without count-in, audio or Play triggers. */
  preparePedals = () => this.startPart.start(true);
  play = () => {
    if (this.state.mainLost) this.set({ mainLost: null });
    if (this.state.slept) this.set({ slept: null });
    return this.startPart.start(false);
  };

  /** Keeps the place in the song for a renderer crash: the playlist entry, the time, and whether cues are armed. Library songs only. */
  saveResume = (): void => {
    const { player, queued } = this.state;
    const library = useSongLibrary.getState();
    const songId = library.queue[library.position];
    if (!player || !queued || !songId) return;
    // A song that stopped at its end is a finished set or song, not a place to come back to.
    if (!this.state.playing && player.duration > 0 && clockPosition() >= player.duration) return;
    saveResumePoint({
      version: 1,
      savedAt: Date.now(),
      playlistId: library.playingSet,
      queue: [...library.queue],
      position: library.position,
      songId,
      songTime: clockPosition(),
      playing: this.state.playing,
      sendCues: this.armed,
      stageMode: this.locked,
      overrides: [...library.queueOverrides],
    });
  };

  seek = async (value: number) => {
    if (this.locked) return;
    await this.moveTo(value);
  };

  /** Stops and moves to a song time, whatever the stage lock says: `seek` checks the lock. */
  private async moveTo(value: number) {
    this.pause();
    await this.state.player?.seek(value);
    setClockPosition(value);
    // The notice after a sleep offers to continue from where the song stands, which has just moved.
    if (this.state.slept) this.set({ slept: { ...this.state.slept, position: value } });
    this.saveResume();
    if (hasPedalRhythm(this.state.cues)) this.set({ rhythmRestart: !canStartRhythm(this.state.cues, value) });
  }

  /** Returns the pedal and audio to a reproducible starting state. */
  playFromBeginning = async () => {
    this.pause();
    if (this.locked) {
      this.fail("Leave stage mode to restart from the beginning.");
      return;
    }
    await this.seek(this.state.player?.start ?? 0);
    if (this.state.queued) useSongLibrary.getState().resumePlaylist();
    await this.play();
  };

  /** Play, or start the whole playlist when the queue is at its end. */
  startPlayback = () => {
    if (this.state.rehearsal) {
      void this.play();
      return;
    }
    if (stageOperationActive()) {
      this.fail("Close native pedal transfer before starting playback.");
      return;
    }
    const library = useSongLibrary.getState();
    const { player, queued } = this.state;
    // A set of one song is still a set: it resumes as the set, so a play counted afterwards records it.
    if (queued && (library.queue.length > 1 || !!library.playingSet)) {
      if (player && player.position >= player.duration) {
        if (library.position === library.queue.length - 1) void library.playPlaylist(library.queue, 0, library.playingSet ?? undefined);
        else {
          library.resumePlaylist();
          void library.advancePlaylist();
        }
        return;
      }
      library.resumePlaylist();
    }
    void this.play();
  };

  skip = (offset: number) => {
    this.batch(() => {
      this.cancelPendingStart();
      this.dropSectionPlan();
      this.dropChained();
      const wasPlaying = this.state.playing;
      this.state.player?.pause();
      this.set({ playing: false });
      this.panic();
      if (wasPlaying) this.sendTriggers("stop");
      void useSongLibrary.getState().skipPlaylist(offset);
    });
  };

  /** The one-time tempo message a start sends, or null when it sends none. Throws when the tempo is out of range. */
  tempoMessages(armed: boolean, output: MidiOutput | undefined, rate?: number) {
    return this.startPart.tempoMessages(armed, output, rate);
  }

  /** Read-only: this never consumes repeat rules or sends MIDI. */
  preparationPreview() {
    return this.startPart.preparationPreview();
  }

  /** Crossfades into the next playlist song now. Returns false when no next song is ready, or a join is already planned. */
  crossfadeNext = () => this.playlistPart.crossfadeNext();

  /** Chains the next playlist song onto this one once its join is close, so the two play on one clock. Checked until it is chained. */
  planNext() {
    return this.playlistPart.planNext();
  }

  /**
   * What the playing song does at its end: the playlist entry's override when it has one, otherwise the song's own. The entry playing
   * is locked, so its override cannot change while it plays.
   */
  behaviourOf(player: StemPlayer) {
    return this.playlistPart.behaviourOf(player);
  }

  /** Undoes the chained song, if it has not been taken over: the outgoing song then runs to its own end. */
  dropChained() {
    return this.playlistPart.dropChained();
  }

  /** Stop playback, release the output and disarm. */
  panicAndDisarm = () => {
    this.batch(() => {
      this.pause();
      this.panic();
      this.disarm();
    });
    // After the flush: the carry effect would otherwise store the disarmed state over this reset.
    if (this.state.queued) useSongLibrary.getState().rememberMidi(null);
  };

  /** Enable USB / system MIDI. Always asks for a fresh access, so a port re-enumerated since then is the object sent to. */
  connectMidi = () => this.outputPart.connectMidi();

  openMidi() {
    return this.outputPart.openMidi();
  }

  // ---- sections ------------------------------------------------------------------------------------------------

  /** The MIDI clock time at which the audio clock reads `ctx`. Both clocks are in step while playing. */
  clockOf(ctx: number) {
    return this.sectionsPart.clockOf(ctx);
  }

  /** Tells the scheduler the waiting plan. Called on each decision, and when a scheduler starts while a plan waits. */
  midiPlan() {
    return this.sectionsPart.midiPlan();
  }

  sendPlan() {
    return this.sectionsPart.sendPlan();
  }

  /** Forgets a decision because playback stopped. Any jump was dropped by the player, and the live state goes back to what it was. */
  dropSectionPlan() {
    return this.sectionsPart.dropSectionPlan();
  }

  /** Every 50 ms while playing: carries out a decision once its boundary has passed, and decides the next boundary when it is close. */
  tickSections = () => {
    this.sectionsPart.tickSections();
    this.tickBandVariant();
  };

  private tickBandVariant(): void {
    const { player, pendingBandVariant, sections } = this.state;
    if (!player?.liveBandAvailable) return;
    const position = player.position;
    this.tickBandPedal(player);
    if (pendingBandVariant && player.commitBandSwitch()) {
      this.set({ bandVariant: pendingBandVariant.variant, pendingBandVariant: null, bandVariantLog: [...this.state.bandVariantLog, pendingBandVariant].slice(-200) });
      this.bandAutoReturn = pendingBandVariant.variant !== "normal" && this.bandReturnAtSection;
    }
    if (this.bandAutoReturn && !this.state.pendingBandVariant && this.state.bandVariant !== "normal") {
      const next = sections.filter((section) => section.start > position && section.start < player.duration)
        .sort((a, b) => a.start - b.start)[0];
      if (next && player.audioTimeOf(next.start) - player.audioNow < 0.3 && player.setBandVariant("normal", next.start)) {
        this.set({ pendingBandVariant: { variant: "normal", at: next.start } });
      } else if (position < this.bandLastPosition || sections.some((section) => section.start > this.bandLastPosition && section.start <= position)) {
        player.setBandVariant("normal");
        const change = { variant: "normal" as const, at: position };
        this.set({ bandVariant: "normal", bandVariantLog: [...this.state.bandVariantLog, change].slice(-200) });
        this.bandAutoReturn = false;
      }
    }
    this.bandLastPosition = position;
  }

  private bandPedalControls(player: StemPlayer): RhythmControls | null {
    if (!this.armed || !player.isPlaying || !hasPedalRhythm(this.state.cues)) return null;
    const key = this.songSettingsKey;
    const saved = readOptions<{ partChoice?: { drums?: string } }>(key, {});
    if (saved.partChoice?.drums !== "pedal") return null;
    const auto = currentRhythmAutomation({ key, title: "", duration: player.length, settings: readSettings(key) });
    if (!auto) return null;
    const assignments = rhythmControlOverrides(usePedalLibrary.getState());
    const controls = { ...auto.controls, ...assignments };
    const used = [controls.start, controls.fill, controls.stop, controls.division];
    const available = (cc: number | undefined): cc is number => cc !== undefined &&
      Number.isInteger(cc) && ((cc >= 1 && cc <= 31) || (cc >= 64 && cc <= 95)) && !used.includes(cc);
    return {
      ...controls,
      break: available(assignments.break) && assignments.break !== assignments.level ? assignments.break : undefined,
      level: available(assignments.level) && assignments.level !== assignments.break ? assignments.level : undefined,
    };
  }

  /** Reuses the audio clock for the pedal's bar changes and leaves the song's regular cue queue intact. */
  private tickBandPedal(player: StemPlayer): void {
    const { bandVariant, pendingBandVariant, cues, bpm, timing } = this.state;
    if (bandVariant === "normal" && !pendingBandVariant) return;
    const controls = this.bandPedalControls(player);
    if (!controls) return;
    const position = player.position;
    if (position < 0) return;
    const status = 0xb0 | (controls.channel - 1);
    const near = (at: number, lead = 0) => {
      const due = player.audioTimeOf(at - lead) - player.audioNow;
      return due >= -0.06 && due <= 0.06;
    };
    const time = (at: number) => Math.max(performance.now(), this.clockOf(player.audioTimeOf(at)) - performance.timeOrigin);
    const send = (cc: number, value: number, at: number, label: string) =>
      this.sendPerformance([status, cc, value], time(at), `RC-10R live: ${label}`);
    const pulse = (cc: number, at: number, label: string) => {
      const due = time(at);
      this.sendPerformance([status, cc, 127], due, `RC-10R live: ${label}`);
      this.sendPerformance([status, cc, 0], due + 100, `RC-10R live: ${label}`);
    };
    const rhythm = cues.filter((cue) => cue.managed === "rhythm" && !cue.trigger);
    const first = rhythm.find((cue) => cue.label === "RC-10R: Start rhythm")?.time ?? Infinity;
    const last = rhythm.find((cue) => cue.label === "RC-10R: Play ending and stop")?.time ?? player.duration;
    const levels = rhythm.filter((cue) => cue.label?.startsWith("RC-10R: Rhythm level"));
    const levelAt = (at: number) => levels.findLast((cue) => cue.time <= at + 0.001)?.messages[0]?.[2] ?? DEFAULT_RHYTHM_LEVEL;
    const setLevel = (mode: BandVariant, at: number) => {
      if (controls.level !== undefined) send(controls.level, liveRhythmLevel(levelAt(at), mode), at, BAND_VARIANT_LABELS[mode]);
    };
    if (pendingBandVariant && pendingBandVariant.at >= first && pendingBandVariant.at < last &&
        pendingBandVariant.at !== this.liveRhythmChangeAt && near(pendingBandVariant.at)) {
      const { variant, at } = pendingBandVariant;
      if (variant === "soft" || variant === "lift" || variant === "normal") setLevel(variant, at);
      if (variant === "lift") pulse(controls.fill, at, "Lift fill");
      this.liveRhythmChangeAt = at;
    }
    const upcomingLevel = levels.find((cue) => cue.time > position - 0.06 && near(cue.time) && cue.time !== this.liveRhythmLevelAt);
    if (upcomingLevel && (bandVariant === "lift" || bandVariant === "soft") && (!pendingBandVariant || upcomingLevel.time < pendingBandVariant.at)) {
      setLevel(bandVariant, upcomingLevel.time + 0.008);
      this.liveRhythmLevelAt = upcomingLevel.time;
    }
    const grid = this.bandGrid ?? fixedBeatGrid(bpm || 120, this.bandFirstBeat, timing.beatsPerBar, player.length);
    const bar = nextBandBar(grid, position);
    const outAtBar = bar && (pendingBandVariant && pendingBandVariant.at <= bar.at ? pendingBandVariant.variant : bandVariant) === "out";
    if (bar && outAtBar && controls.break !== undefined && bar.at > first && bar.at < last &&
        bar.at !== this.liveRhythmBreakAt && near(bar.at, RHYTHM_BREAK_LEAD_S)) {
      const at = bar.at - RHYTHM_BREAK_LEAD_S;
      if (!rhythm.some((cue) => cue.label === "RC-10R: Rhythm break" && Math.abs(cue.time - at) < 0.05)) pulse(controls.break, at, "Band out break");
      this.liveRhythmBreakAt = bar.at;
    }
  }

  changeBandVariant = (requested: BandVariant | "toggle"): Hint => {
    const { player, bandVariant, pendingBandVariant, bpm, timing } = this.state;
    if (!player?.liveBandAvailable) return "Generate a band part first.";
    const active = pendingBandVariant?.variant ?? bandVariant;
    const variant = requested === "toggle" ? (active === "lift" ? "normal" : "lift") : requested;
    if ((variant === "lift" || variant === "soft") && !player.renderedBandAvailable) return "Turn on live band changes in Band settings and generate the parts.";
    if (!player.isPlaying) {
      player.setBandVariant(variant);
      this.bandAutoReturn = variant !== "normal" && this.bandReturnAtSection;
      this.set({ bandVariant: variant, pendingBandVariant: null });
      return;
    }
    const grid = this.bandGrid ?? fixedBeatGrid(bpm || 120, this.bandFirstBeat, timing.beatsPerBar, player.length);
    const next = nextBandBar(grid, player.position);
    if (!next || next.at >= player.duration) return "There is no next bar in this song.";
    if (pendingBandVariant && (pendingBandVariant.at === this.liveRhythmChangeAt || pendingBandVariant.at === this.liveRhythmBreakAt))
      return "The pedal change is already taking effect.";
    if (!player.setBandVariant(variant, next.at, next.precedingBar)) return "The band change is already taking effect.";
    this.set({ pendingBandVariant: { variant, at: next.at } });
    return `${BAND_VARIANT_LABELS[variant]} at next bar.`;
  };

  cancelBandVariant = (): void => {
    const pending = this.state.pendingBandVariant;
    if (pending && (pending.at === this.liveRhythmChangeAt || pending.at === this.liveRhythmBreakAt)) return;
    if (this.state.player?.cancelBandSwitch()) this.set({ pendingBandVariant: null });
  };

  /**
   * Sets the song's speed and pitch. The render is built in the background; the newest request wins. A built render is swapped in at
   * the next beat while the song plays, and applied at once while it is stopped.
   */
  setSpeed = (requested: Partial<SpeedSettings>) => this.sectionsPart.setSpeed(requested);

  /** A tap arms a jump to the section for the next boundary. While stopped it moves the playhead to the section's start instead. */
  tapSection = (id: string) => this.sectionsPart.tapSection(id);

  /** A second tap on the armed section: jumps now, after the MIDI lookahead, so queued cues still belong to the passage being left. */
  jumpSectionNow = (id: string) => this.sectionsPart.jumpSectionNow(id);

  /** Loops a section until it is released; tapping the looping section releases it. */
  toggleSectionLoop = (id: string) => this.sectionsPart.toggleSectionLoop(id);

  /** Releases the loop of the section being played, whether it was started live or is the section's own mode. */
  releaseSectionLoop = () => this.sectionsPart.releaseSectionLoop();

  /** Cancels the armed jump. A decision already made for it is put back too, where that is still possible. */
  cancelSectionJump = () => this.sectionsPart.cancelSectionJump();

  // ---- remote control ------------------------------------------------------------------------------------------

  observeRig = (bytes: readonly number[], incoming: boolean, timestamp?: number) => this.rigPart.observe(bytes, incoming, timestamp);
  clearQueuedRig = () => this.rigPart.clearQueued();
  resetRig = (start = false) => this.rigPart.reset(start);
  solo = (mode: SoloMode) => this.rigPart.solo(mode);

  /** Supplies the performance screen's view actions (stage, click, mixer, tap, lyrics). Called again whenever they change. */
  setView(view: ViewHost) {
    return this.remotePart.setView(view);
  }

  /** Every key press from the window. Returns true when Learn or a binding took it; a key in a text field is never taken. */
  keyDown = (e: KeyboardEvent) => this.remotePart.keyDown(e);

  /** One message from the selected input: learned while Learn is open, otherwise it runs the bindings or selects a song. */
  receiveMidi = (data: Uint8Array) => this.remotePart.receiveMidi(data);

  /**
   * A transport action a band follower asked for (spec 44). Anything that is not one of the follower actions is ignored. A stop needs a
   * second press, as a double-press binding does, so the performer sees "press again" before the song stops.
   */
  runFollowerAction(action: string) {
    return this.remotePart.runFollowerAction(action);
  }

  /** The playable sections in song order, and the index of the one the playhead is in (-1 when none). */
  sectionOrder() {
    return this.sectionsPart.sectionOrder();
  }

  stepSection(step: 1 | -1) {
    return this.sectionsPart.stepSection(step);
  }

  sectionAt(n: number, run: (id: string) => void) {
    return this.sectionsPart.sectionAt(n, run);
  }
}

/** Subscribes a component to the session state. */
export function useSession<T>(session: PerformanceSession, select: (state: SessionState) => T): T {
  return useStore(session.store, select);
}
