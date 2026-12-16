import type { ClockSource } from "@/song/performance/beat-clock";
import { SongPreparationStatus } from "./SongPreparationStatus";
import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { useSong } from "@/song/store";
import { useSongLibrary } from "@/song/library";
import { useSession, type PerformanceSession } from "@/song/performance/session";
import { isMetronomeMode, METRONOME_MODES, type MetronomeMode } from "@/song/performance/rhythm";
import { clampCrossfade } from "@/song/performance/transition";
import { readCrossfade, writeCrossfade } from "@/song/performance/crossfade";
import { CLICK_SOUNDS, isClickSound, isCountInSound, type ClickSounds, type ClickSoundsOwn } from "@/song/performance/click-sound";
import { LEAD_IN_LIMITS, type LeadIn, type LeadInKey, type LeadInOwn } from "@/song/performance/lead-in";
import { ClickSoundOptions } from "./ClickSoundOptions";
import { ClickSampleSettings, SectionCallSettings, useClickSampleSync } from "./ClickSampleSettings";
import { MidiClickSettingsView, useMidiClick } from "./MidiClickSettings";
import { parseSeconds } from "./format";
import { BeatIndicator } from "./BeatIndicator";
import { HelpNote } from "@/components/ui/help-note";
import { PedalSilentCheck } from "./PedalSilentCheck";
import { useMyRigMode } from "@/state/my-rig-mode";

const field = "rounded border border-seam bg-transparent p-2";

/** A typed value kept within the key's range. Count-in and pre-roll are whole beats or bars. */
const limit = (key: LeadInKey, text: string): number => {
  const { min, max } = LEAD_IN_LIMITS[key];
  const value = Number(text) || 0;
  return Math.min(max, Math.max(min, key === "startDelay" ? value : Math.round(value)));
};

/** The folded click and clock line in My rig mode, e.g. "metronome while playing, 1 bar count-in, MIDI Clock on". */
export function clickSummary(mode: MetronomeMode, countInBars: number, clock: boolean, timecode: boolean): string {
  const metronomeLabel = METRONOME_MODES.find((m) => m.id === mode)?.label.toLowerCase() ?? mode;
  const countIn = countInBars === 0 ? "no count-in" : `${bars(countInBars)} count-in`;
  const sync = timecode ? "timecode on" : clock ? "MIDI Clock on" : "no clock";
  return `metronome ${metronomeLabel}, ${countIn}, ${sync}`;
}

const bars = (count: number): string => (count === 0 ? "off" : `${count} bar${count === 1 ? "" : "s"}`);

/**
 * The song BPM as a text field. Typing keeps the text, so a half-typed value is not clamped:
 * values are committed, clamped to 30–300, on blur or Enter.
 * Escape drops the typed text and shows the current BPM again.
 */
export function BpmField({ bpm, disabled, onBpm }: { bpm: number; disabled: boolean; onBpm: (value: number) => void }) {
  // The typed text while editing; null shows the BPM itself, so a change from outside shows while not editing.
  const [draft, setDraft] = useState<string | null>(null);
  const commit = (text: string) => {
    const typed = parseSeconds(text);
    if (typed !== null) onBpm(Math.max(30, Math.min(300, typed)));
    setDraft(null);
  };
  return (
    <input
      className={field + " w-20"}
      aria-label="BPM"
      title="Set the recording’s BPM while stopped. Audio speed and cue timestamps stay unchanged."
      type="text"
      inputMode="decimal"
      disabled={disabled}
      value={draft ?? String(Math.round(bpm * 10) / 10)}
      onChange={(e) => {
        const text = e.target.value;
        setDraft(text);
      }}
      onBlur={() => {
        if (draft !== null) commit(draft);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") commit(e.currentTarget.value);
        if (e.key === "Escape") setDraft(null);
      }}
    />
  );
}

export interface MetronomeSettings {
  metronome: MetronomeMode;
  onMetronome: (value: MetronomeMode) => void;
  firstBeat: number;
  onFirstBeat: (value: number) => void;
  beats: number;
  onBeats: (value: number) => void;
  volume: number;
  onVolume: (value: number) => void;
  /** A song's own count-in, pre-roll and start delay; "" uses the global default */
  lead: LeadInOwn;
  onLead: (key: LeadInKey, value: number | "") => void;
  /** The global defaults, which a song without its own value uses */
  leadDefaults: LeadIn;
  onLeadDefault: (key: LeadInKey, value: number) => void;
  /** A song's own metronome and count-in sounds; "" uses the global default */
  soundOwn: ClickSoundsOwn;
  onSoundOwn: (value: ClickSoundsOwn) => void;
  /** The global default sounds */
  soundDefaults: ClickSounds;
  onSoundDefaults: (value: ClickSounds) => void;
  /** The song's spoken section calls on the click output (spec 230); the switch is shown only when it can be changed */
  sectionCalls?: boolean;
  onSectionCalls?: (on: boolean) => void;
}

const soundLabel = (id: string): string => CLICK_SOUNDS.find((sound) => sound.id === id)?.label ?? id;

/** Playlist controls, library messages, play/seek and the tempo and metronome settings. */
export function PerformanceTransport({
  session,
  stage,
  bpm,
  onBpm,
  onDetect,
  detectDisabled = false,
  detecting = false,
  beatHint,
  onTap,
  onConfirmTempo,
  metronome,
  clockSource,
  drumsChip,
}: {
  session: PerformanceSession;
  stage: boolean;
  bpm: number;
  onBpm: (value: number) => void;
  /** Detects the tempo again from the audio. Not shown when not given. */
  onDetect?: () => void;
  detectDisabled?: boolean;
  detecting?: boolean;
  /** Finds the beat again from the typed tempo. `lock` keeps that tempo exactly. Not shown when not given. */
  beatHint?: { bpm: number; onFind(lock: boolean): void };
  onTap: () => void;
  /** Keeps the analysed tempo as the performer's own. Not shown when not given (the tempo is already the performer's). */
  onConfirmTempo?: () => void;
  metronome: MetronomeSettings;
  clockSource?: { choice: ClockSource; hasBeats: boolean; onChange: (choice: ClockSource) => void };
  /** Which drums play, shown next to the BPM. */
  drumsChip?: ReactNode;
}) {
  const library = useSongLibrary();
  const [keepExact, setKeepExact] = useState(false);
  const [crossfade, setCrossfade] = useState(readCrossfade);
  const source = useSong((s) => s.source);
  const player = useSession(session, (s) => s.player);
  useClickSampleSync(player);
  const midiClick = useMidiClick(session, player);
  const timecodeOn = useSession(session, (s) => s.timecode.enabled);
  const playing = useSession(session, (s) => s.playing);
  const starting = useSession(session, (s) => s.starting);
  const rhythmRestart = useSession(session, (s) => s.rhythmRestart);
  const queued = useSession(session, (s) => s.queued);
  const tempoOnStart = useSession(session, (s) => s.tempoOnStart);
  const clock = useSession(session, (s) => s.clock);
  const { firstBeat, onFirstBeat } = metronome;
  // The set is playing, but this song's entry asks to wait for Play, so nothing has started it yet.
  // A song that could not be prepared during the last one was loaded after it ended and also waits for Play (spec 220).
  const needsStart = library.playlistPlaying && !playing && library.needsStart?.position === library.position && library.needsStart.id === library.queue[library.position];
  const waitingForPlay = needsStart || (library.playlistPlaying && !playing && library.queueOverrides[library.position]?.autoplay === false);
  // My rig mode (spec 188): the click and clock are set once per song, so they fold into one line that says how they are set.
  const myRig = useMyRigMode((s) => s.enabled);
  const countInBars = metronome.lead.countInBars === "" ? metronome.leadDefaults.countInBars : metronome.lead.countInBars;
  const clickControls = (
    <>
      <label>
        Metronome{" "}
        <select
          aria-label="Metronome mode"
          className={field}
          value={metronome.metronome}
          onChange={(e) => {
            if (isMetronomeMode(e.target.value)) metronome.onMetronome(e.target.value);
          }}
        >
          {METRONOME_MODES.map((mode) => (
            <option key={mode.id} value={mode.id}>
              {mode.label}
            </option>
          ))}
        </select>
      </label>
      <label>
        Sound{" "}
        <select
          aria-label="Metronome sound"
          className={field}
          value={metronome.soundOwn.sound}
          onChange={(e) => {
            if (e.target.value === "" || isClickSound(e.target.value)) metronome.onSoundOwn({ ...metronome.soundOwn, sound: e.target.value });
          }}
        >
          <option value="">Default ({soundLabel(metronome.soundDefaults.sound)})</option>
          <ClickSoundOptions />
        </select>
      </label>
      <Button
        type="button"
        size="sm"
        variant="outline"
        aria-label="Listen to the metronome sound"
        disabled={playing || !player}
        onClick={() => void player?.previewClicks("metronome")}
      >
        Hear click
      </Button>
      <span>
        Count-in{" "}
        <select
          aria-label="Count-in bars"
          className={field}
          disabled={playing}
          value={metronome.lead.countInBars}
          onChange={(e) => metronome.onLead("countInBars", e.target.value === "" ? "" : limit("countInBars", e.target.value))}
        >
          <option value="">Default ({bars(metronome.leadDefaults.countInBars)})</option>
          <option value={0}>Off</option>
          <option value={1}>1 bar</option>
          <option value={2}>2 bars</option>
        </select>
      </span>
      <label>
        Count-in sound{" "}
        <select
          aria-label="Count-in sound"
          className={field}
          value={metronome.soundOwn.countInSound}
          onChange={(e) => {
            if (e.target.value === "" || isCountInSound(e.target.value)) metronome.onSoundOwn({ ...metronome.soundOwn, countInSound: e.target.value });
          }}
        >
          <option value="">
            Default ({metronome.soundDefaults.countInSound === "same" ? "same as metronome" : soundLabel(metronome.soundDefaults.countInSound)})
          </option>
          <option value="same">Same as metronome</option>
          <ClickSoundOptions />
        </select>
      </label>
      <Button
        type="button"
        size="sm"
        variant="outline"
        aria-label="Listen to the count-in sound"
        disabled={playing || !player}
        onClick={() => void player?.previewClicks("countIn")}
      >
        Hear count-in
      </Button>
      <details className="relative">
        <summary className="cursor-pointer">Metronome settings</summary>
        <div className="absolute right-0 z-20 mt-2 w-72 space-y-3 rounded-xl border border-seam bg-background p-4 shadow-xl">
          <p>Follows song playback. The count-in, pre-roll and start delay are saved for each song.</p>
          <label className="block">
            First beat (seconds){" "}
            <input
              aria-label="First beat (seconds)"
              className={field + " w-24"}
              type="number"
              min="0"
              step="0.001"
              disabled={playing}
              value={firstBeat}
              onChange={(e) => {
                const n = Number(e.target.value);
                if (Number.isFinite(n) && n >= 0) onFirstBeat(n);
              }}
            />
          </label>
          <Button variant="outline" disabled={!player || playing} onClick={() => onFirstBeat(Math.round(Math.max(0, player?.position ?? 0) * 1000) / 1000)}>
            Set first beat here
          </Button>
          <Button variant="outline" disabled={playing || firstBeat === 0} onClick={() => onFirstBeat(0)}>
            Reset first beat
          </Button>
          <HelpNote>
            <p>While stopped, seek to the first downbeat and set it here. Clicks begin there; song audio and MIDI cue timestamps stay unchanged.</p>
          </HelpNote>
          <label className="block">
            Beats{" "}
            <select aria-label="Beats" className={field} value={metronome.beats} onChange={(e) => metronome.onBeats(Number(e.target.value))}>
              {[2, 3, 4, 5, 6, 7].map((n) => (
                <option key={n}>{n}</option>
              ))}
            </select>
          </label>
          <div className="space-y-2 rounded border border-seam p-2">
            <p className="font-semibold">This song (empty uses the default)</p>
            <label className="block">
              Count-in{" "}
              <select
                aria-label="Count-in"
                className={field}
                disabled={playing}
                value={metronome.lead.countInBars}
                onChange={(e) => metronome.onLead("countInBars", e.target.value === "" ? "" : limit("countInBars", e.target.value))}
              >
                <option value="">Default ({bars(metronome.leadDefaults.countInBars)})</option>
                <option value={0}>Off</option>
                <option value={1}>1 bar</option>
                <option value={2}>2 bars</option>
              </select>
            </label>
            <label className="block">
              Pre-roll (beats){" "}
              <input
                aria-label="Pre-roll (beats)"
                className={field + " w-20"}
                type="number"
                min="0"
                max="16"
                step="1"
                disabled={playing}
                placeholder={String(metronome.leadDefaults.preRollBeats)}
                value={metronome.lead.preRollBeats}
                onChange={(e) => metronome.onLead("preRollBeats", e.target.value === "" ? "" : limit("preRollBeats", e.target.value))}
              />
            </label>
            <label className="block">
              Start delay (seconds){" "}
              <input
                aria-label="Start delay (seconds)"
                className={field + " w-20"}
                type="number"
                min="0"
                max="10"
                step="0.5"
                placeholder={String(metronome.leadDefaults.startDelay)}
                value={metronome.lead.startDelay}
                onChange={(e) => metronome.onLead("startDelay", e.target.value === "" ? "" : limit("startDelay", e.target.value))}
              />
            </label>
          </div>
          <div className="space-y-2 rounded border border-seam p-2">
            <p className="font-semibold">Defaults for songs without their own</p>
            <label className="block">
              Default count-in{" "}
              <select
                aria-label="Default count-in"
                className={field}
                value={metronome.leadDefaults.countInBars}
                onChange={(e) => metronome.onLeadDefault("countInBars", limit("countInBars", e.target.value))}
              >
                <option value={0}>Off</option>
                <option value={1}>1 bar</option>
                <option value={2}>2 bars</option>
              </select>
            </label>
            <ClickSampleSettings />
            {metronome.onSectionCalls && <SectionCallSettings on={metronome.sectionCalls === true} onChange={metronome.onSectionCalls} />}
            <MidiClickSettingsView midi={midiClick} />
            <label className="block">
              Default sound{" "}
              <select
                aria-label="Default metronome sound"
                className={field}
                value={metronome.soundDefaults.sound}
                onChange={(e) => {
                  if (isClickSound(e.target.value)) metronome.onSoundDefaults({ ...metronome.soundDefaults, sound: e.target.value });
                }}
              >
                <ClickSoundOptions />
              </select>
            </label>
            <label className="block">
              Default count-in sound{" "}
              <select
                aria-label="Default count-in sound"
                className={field}
                value={metronome.soundDefaults.countInSound}
                onChange={(e) => {
                  if (isCountInSound(e.target.value)) metronome.onSoundDefaults({ ...metronome.soundDefaults, countInSound: e.target.value });
                }}
              >
                <option value="same">Same as metronome</option>
                <ClickSoundOptions />
              </select>
            </label>
            <label className="block">
              Default pre-roll (beats){" "}
              <input
                aria-label="Default pre-roll (beats)"
                className={field + " w-20"}
                type="number"
                min="0"
                max="16"
                step="1"
                value={metronome.leadDefaults.preRollBeats}
                onChange={(e) => metronome.onLeadDefault("preRollBeats", limit("preRollBeats", e.target.value))}
              />
            </label>
            <label className="block">
              Default start delay (seconds){" "}
              <input
                aria-label="Default start delay (seconds)"
                className={field + " w-20"}
                type="number"
                min="0"
                max="10"
                step="0.5"
                value={metronome.leadDefaults.startDelay}
                onChange={(e) => metronome.onLeadDefault("startDelay", limit("startDelay", e.target.value))}
              />
            </label>
          </div>
          <label className="block">
            Metronome volume{" "}
            <input
              aria-label="Metronome volume"
              type="range"
              min="0"
              max="1"
              step="0.01"
              value={metronome.volume}
              onChange={(e) => metronome.onVolume(Number(e.target.value))}
            />
          </label>
          <HelpNote>
            <p>Set BPM to match the recording. Beat one is at the start of the audio; this does not detect tempo or stretch audio.</p>
          </HelpNote>
        </div>
      </details>
    </>
  );
  const clockControls = (
    <>
      <label>
        <input
          type="checkbox"
          aria-label="MIDI Clock (24 PPQN)"
          disabled={tempoOnStart || timecodeOn}
          checked={clock}
          onChange={(e) => session.setClock(e.target.checked)}
        />{" "}
        Send MIDI Clock
      </label>
      {clockSource && (
        <label className="flex flex-wrap items-center gap-2">
          Clock follows
          <select
            className={field}
            disabled={playing || starting || !clockSource.hasBeats}
            value={clockSource.hasBeats ? clockSource.choice : "tempo"}
            onChange={(event) => clockSource.onChange(event.target.value === "beats" ? "beats" : "tempo")}
          >
            <option value="tempo">Written tempo</option>
            <option value="beats">The song’s beats</option>
          </select>
          {!clockSource.hasBeats && <span>Generate the band or detect beats first.</span>}
        </label>
      )}
    </>
  );
  return (
    <>
      {/* A single song has no playlist to show: no position, no Stop playlist, no "Next: End of set". */}
      {queued && library.queue.length > 1 && (
        <div aria-label="Playlist transport" className="flex flex-wrap items-center gap-3 rounded border border-seam p-3">
          <strong>{library.index.songs.find((s) => s.id === source?.libraryId)?.title}</strong>
          <span>
            {library.position + 1} / {library.queue.length}
          </span>
          <Button variant="outline" disabled={library.busy || library.position <= 0} onClick={() => session.skip(-1)}>
            Previous song
          </Button>
          <Button variant="outline" disabled={library.busy || library.position + 1 >= library.queue.length} onClick={() => session.skip(1)}>
            Next song
          </Button>
          <label className="flex items-center gap-2">
            Crossfade (s)
            <input
              type="number"
              min={0}
              max={10}
              step={0.5}
              className={field}
              value={crossfade}
              onChange={(e) => {
                const value = clampCrossfade(Number(e.target.value));
                setCrossfade(value);
                writeCrossfade(value);
              }}
            />
          </label>
          <Button
            variant="outline"
            disabled={!playing || !library.preparedNext()}
            title="Starts the next song now and fades this one out over the crossfade length. Needs the next song loaded."
            onClick={() => session.crossfadeNext()}
          >
            Crossfade to next
          </Button>
          <Button
            variant="outline"
            onClick={() => {
              session.pause();
              library.pausePlaylist();
            }}
          >
            Stop playlist
          </Button>
          <span>
            {library.busy
              ? "Loading next song..."
              : !library.playlistPlaying
                ? "Playlist paused"
                : waitingForPlay
                  ? "Playlist waiting for Play"
                  : "Playlist playing"}{" "}
            · Next: {library.index.songs.find((s) => s.id === library.queue[library.position + 1])?.title ?? "End of set"}
          </span>
          <div className="w-full">
            <HelpNote>
              <p>Songs advance automatically while the playlist is playing. MIDI output stays armed for this set while the same device remains connected.</p>
            </HelpNote>
          </div>
        </div>
      )}
      {library.error && (
        <p role="alert" className="text-red-400">
          {library.error}
        </p>
      )}
      {queued && library.notice === "Playlist finished." && <p role="status">Playlist finished.</p>}
      {queued && needsStart && (
        <p role="status" className="text-led-warn">Next song needs a start. It could not be prepared during the last song. Press Play when you're ready.</p>
      )}
      <SongPreparationStatus session={session} />
      <PedalSilentCheck playing={playing} />
      {rhythmRestart && <p role="status">RC-10R needs a restart to align its drums. Play from beginning.</p>}
      {(rhythmRestart || !source) && (
        <div className="flex flex-wrap items-center gap-3">
          {rhythmRestart && (
            <Button disabled={!player || library.busy || starting || stage} onClick={() => void session.playFromBeginning()}>
              Play from beginning
            </Button>
          )}
          {!source && <span>Open a song in Stems to perform.</span>}
        </div>
      )}
      {/* Three groups in a fixed order: what the song's tempo is, what the click does, and the MIDI clock.
          Play, rewind and the position live in the transport bar at the bottom. */}
      <div className="flex flex-wrap items-start gap-x-8 gap-y-4 text-sm">
        <ControlGroup label="Tempo">
          <label className="flex items-center gap-2">
            <span className="sr-only">Song BPM</span>
            <BpmField bpm={bpm} disabled={playing} onBpm={onBpm} />
            <span className="text-silkscreen-3">BPM</span>
          </label>
          <Button variant="outline" size="sm" disabled={playing} title="Tap the tempo (T). Sets the song BPM while stopped." onClick={onTap}>
            Tap tempo
          </Button>
          {onDetect && (
            <Button variant="outline" size="sm" disabled={detectDisabled} title="Detect the tempo from the audio" onClick={onDetect}>
              {detecting ? "Detecting…" : "Detect"}
            </Button>
          )}
          {onConfirmTempo && (
            <Button variant="ghost" size="sm" disabled={playing} aria-label="Keep this tempo" title="Keep this tempo: analysing again will not change it." onClick={onConfirmTempo}>
              Confirm {tempoLabel(bpm)}
            </Button>
          )}
          <BeatIndicator bpm={bpm} beats={metronome.beats} firstBeat={metronome.firstBeat} />
          {beatHint && (
            <>
              <Button
                variant="outline"
                size="sm"
                disabled={detectDisabled || playing}
                title={`Find the beat again from ${beatHint.bpm} BPM, so the click lines up with the recording`}
                onClick={() => beatHint.onFind(keepExact)}
              >
                Find the beat at {beatHint.bpm} BPM
              </Button>
              <label className="flex items-center gap-1.5 text-xs">
                <Checkbox checked={keepExact} onCheckedChange={(value) => setKeepExact(value === true)} />
                Keep exactly {beatHint.bpm}
              </label>
            </>
          )}
        </ControlGroup>
        {myRig ? (
          <ControlGroup label="Click">
            <details aria-label="Click & clock">
              <summary className="cursor-pointer">{clickSummary(metronome.metronome, countInBars, clock, timecodeOn)}</summary>
              <div className="mt-2 flex flex-wrap items-center gap-3">
                {clickControls}
                {clockControls}
              </div>
            </details>
          </ControlGroup>
        ) : (
          <>
            <ControlGroup label="Click">{clickControls}</ControlGroup>
            <ControlGroup label="MIDI clock">{clockControls}</ControlGroup>
          </>
        )}
        {drumsChip && <ControlGroup label="Drums">{drumsChip}</ControlGroup>}
      </div>
    </>
  );
}

/** A labelled group of Play view controls. The label sits above the controls so the row never reflows around it. */
function ControlGroup({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div role="group" aria-label={label} className="flex min-w-0 flex-col gap-1.5">
      <span className="text-xs font-semibold text-silkscreen-3">{label}</span>
      <div className="flex flex-wrap items-center gap-2.5">{children}</div>
    </div>
  );
}

function tempoLabel(bpm: number | string): string {
  const value = Number(bpm);
  return Number.isFinite(value) && value > 0 ? `${Math.round(value * 10) / 10} BPM` : "tempo";
}
