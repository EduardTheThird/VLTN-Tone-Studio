import { readRigTempo, rigTempoPlan } from "./rig-tempo";
import { parseBandSettings } from "../band/arrangement";
import { extraKeysIn } from "../band/extras";
import { variantExtraBytes } from "../band/live-variants";
import type { MissingToneFile } from "../band/tone-check";
import { expandSectionCues, timedCues } from "./chart";
import { lastPresets, type JoinSide } from "./join-preview";
import { hasPedalRhythm, hasSavedPedalRhythm } from "./rhythm-runtime";
import { cuesForDrums, savedDrumSource } from "../band/drum-source";
import type { EntryOverride } from "@shared/entry-overrides";
import { PreparationHistory } from "./preparation-repeat";
import { preparationSequence, type PreparationSequence } from "./preparation-sequence";
import { preparationPreflight } from "./preparation-preflight";
import { savedPreparation, PREPARATION_DEFAULTS, type PreparationSettings } from "./start-preparation";
import { ownLeadIn, resolveLeadIn, songCountIn, LEAD_IN_DEFAULTS, type LeadIn } from "./lead-in";
import { preRollStart } from "./rhythm";
import { pedalTempoMessages } from "./pedal-tempo";
import type { LibraryPreflightSong } from "@shared/song-library";
import { trackKey, trackKindOf } from "@shared/song-library";
import { midiPreflight, type PreflightOptions } from "./midi-preflight";
import { parseSongRig, rigSetupWarnings, type RigLibrary } from "./rig";
import { rigCheck, type RigFacts } from "./rig-check";
import type { MidiMacro } from "./midi-macros";
import type { Cue } from "./chart";
import { parseSections } from "./sections";
import { midiFileFromOptions } from "./smf";
import { songCues } from "./song-cues";
import { needsPerformanceMidi } from "./song-readiness";
import { playedTrimStart, storedShape } from "./song-shape";
import { playRange } from "./transition";
import { clampSpeed, effectiveBpm } from "./speed";
import { orderedKeys } from "../tracks";
import { describeBinding, type Binding } from "./bindings";
import { readTempoSource } from "./tempo-source";
import { bindingClaiming, triggerClashes, type SongEntry } from "./song-triggers";
import { pedalDrumsOffWarning } from "../band/drum-source";
import { currentRhythmAutomation } from "./rhythm-automation";
import type { RhythmControls } from "./rhythm-automation";
import { rc10rSettingChecks, songRc10rExpectations, type SavedRc10rReading } from "../band/rc10r-pedal-state";
import { pairMemory, pairNote, type EntryMemory, type PairMemory } from "./join-memory";
import { rc10rBenchLine, type BenchResult } from "./bench-result";
import { buildCueSheet } from "./cue-sheet";

/** A pedal reading older than this may not match the pedal any more, so Check playlist gives its date. */
const RC10R_READING_STALE_MS = 7 * 24 * 60 * 60 * 1000;

/** The part of a song that plays, when its stored options trim it. Null for a song that plays whole. */
function trimRange(duration: number, options: object): { start: number; end: number } | undefined {
  const raw = options as Record<string, unknown>;
  const shape = { ...storedShape(raw), trimStart: playedTrimStart(raw) };
  if (shape.trimStart === undefined && shape.trimEnd === undefined) return undefined;
  return playRange(duration, shape);
}
/** Whether a song's saved options choose RC-10R pedal drums. */
function choosesPedalDrums(options: string | undefined): boolean {
  try {
    return JSON.parse(options || "{}")?.partChoice?.drums === "pedal";
  } catch {
    return false;
  }
}
/** The facts of one entry that its joins with the entries before and after it depend on. */
function sideOfJoin(
  entry: number,
  title: string,
  song: Parameters<typeof savedDrumSource>[0],
  options: Record<string, unknown>,
  cues: Cue[],
  plan: PreparationSequence | null,
  facts: { duration: number; rate: number; leadInDefaults: LeadIn; clock: boolean; override: EntryOverride | null },
): JoinSide {
  const range = trimRange(facts.duration, options) ?? { start: 0, end: facts.duration };
  const timing = songCountIn(song.settings, facts.leadInDefaults);
  const drums = savedDrumSource(song, options, true);
  const sent = drums ? cuesForDrums(cues, drums.choice, drums.source) : cues;
  const timed = timedCues(expandSectionCues(sent, parseSections(options.sections))).sort((a, b) => a.time - b.time);
  const sends = (plan?.steps ?? []).flatMap((step) => (step.kind === "send" ? step.commands.map((command) => command.bytes) : []));
  const opening = [...sends, ...timed.filter((cue) => cue.time <= range.start + 0.01).flatMap((cue) => cue.messages)];
  const groups = (plan?.steps ?? []).filter((step) => step.kind === "send" && step.commands.length > 0).length;
  return {
    entry: entry + 1,
    title,
    bpm: effectiveBpm(timing.bpm, facts.rate),
    beatsPerBar: timing.beatsPerBar,
    countInBars: timing.countInBars,
    seconds: (range.end - range.start) / (facts.rate > 0 ? facts.rate : 1),
    endBehaviour: facts.override?.endBehaviour ?? storedShape(options).endBehaviour,
    waitsForPlay: facts.override?.autoplay === false,
    rhythmCues: hasPedalRhythm(sent),
    savedRhythm: hasSavedPedalRhythm(song.settings),
    preparation: groups ? { groups, waitMs: plan!.totalWaitMs } : null,
    drums: drums?.source.plays ?? null,
    clock: facts.clock,
    opening: lastPresets(opening),
    closing: lastPresets([...opening, ...timed.filter((cue) => cue.time > range.start + 0.01 && cue.time <= range.end).flatMap((cue) => cue.messages)]),
  };
}

export interface PlaylistCheck {
  entry: number;
  id: string;
  title: string;
  errors: string[];
  warnings: string[];
  /** Optional section navigation and intentional trim advice, separate from performance warnings. */
  advice: string[];
  /** Information only, shown without the warning label */
  notes: string[];
  /** Tone files of the song's bass and drum chains that are not on this computer (tone-preflight.ts), for the report to offer to download. */
  missingTones?: MissingToneFile[];
  /** Fresh-load preparation from the saved playable beginning, with no live repeat history. */
  preparation?: PreparationSequence;
  /** What the join into and out of this entry needs to know (spec 228). Missing when the song cannot be played. */
  joinSide?: JoinSide;
  /** The decoded audio this entry and the next one need together (spec 220). Unset when the song could not be checked. */
  memory?: PairMemory;
}
export function playlistPreflight(
  ids: string[],
  songs: LibraryPreflightSong[],
  config: {
    tempoOnStart: boolean;
    tempoChannel: number;
    outputName?: string;
    timecode?: boolean;
    pedals: PreflightOptions["pedals"];
    /** The GP-150 / GP-180 preset names as last known, to warn about a cue that recalls a preset which has changed. */
    presetNames?: PreflightOptions["presetNames"];
    manualPresets?: PreflightOptions["manualPresets"];
    /** This computer's named MIDI outputs. A song whose cues go to one that is missing or off is warned about. */
    destinations?: PreflightOptions["destinations"];
    /** Whether a song's speed or pitch render was built in advance. Unset means the render is not checked. */
    renderReady?: (id: string) => boolean;
    /** The MIDI macros the charts refer to. A chart that uses a missing one cannot play. */
    macros?: readonly MidiMacro[];
    /** Every saved song with its MIDI trigger, so a trigger shared with another song, or answered by a binding, is named. */
    songs?: readonly SongEntry[];
    bindings?: readonly Binding[];
    rhythmControls?: Partial<RhythmControls>;
    preparationDefaults?: PreparationSettings;
    leadInDefaults?: LeadIn;
    /** The connected GP-150 / GP-180's settings and the app's side. Its issues are added once, to the first entry; `appClock` is taken from the songs. */
    rig?: RigFacts | null;
    rigLibrary?: RigLibrary;
    /** Whether the cues are armed now. Unset skips the pedal drums check; false warns about every song that chose RC-10R drums. */
    cuesArmed?: boolean;
    /**
     * The RC-10R settings last read in a storage session (spec 191). Null means never read. Unset skips the check. Songs that chose RC-10R
     * drums are checked against it.
     */
    rc10rReading?: SavedRc10rReading | null;
    /** The time now, for the age of the RC-10R reading. */
    now?: number;
    /** The playlist's entry overrides, aligned with `ids`, for what each entry does at its end and whether it waits for Play. */
    overrides?: readonly (EntryOverride | null)[];
    /** The bench results saved with each song (spec 222), for a line on its newest RC-10R test. Unset skips the line. */
    benchResults?: (id: string) => readonly BenchResult[];
  },
): PlaylistCheck[] {
  const byId = new Map(songs.map((s) => [s.id, s]));
  let anyClock = false;
  const memory: EntryMemory[] = [];
  const checks: PlaylistCheck[] = ids.map((id, entry) => {
    const saved = byId.get(id),
      song = saved?.song;
    const errors = [...(saved?.errors ?? ["Song was not checked."])],
      warnings: string[] = [],
      notes: string[] = [],
      advice: string[] = [];
    let preparation: PreparationSequence | undefined;
    let joinSide: JoinSide | undefined;
    if (song) {
      if (config.tempoOnStart && !config.outputName)
        warnings.push("Automatic tempo is enabled but no MIDI output preference is saved. Select and arm the intended output before performing.");
      let options: Record<string, unknown> & {
        clock?: boolean;
        sections?: unknown;
        beats?: unknown;
        firstBeat?: unknown;
        analysis?: unknown;
        tempoSource?: unknown;
        preRollBeats?: unknown;
        preparation?: unknown;
      } = {};
      try {
        const value = JSON.parse(song.settings[":options"] || "{}");
        if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error();
        options = value;
      } catch {
        errors.push("Saved performance options are invalid.");
      }
      anyClock ||= options.clock === true;
      if (config.rigLibrary && options.rig) warnings.push(...rigSetupWarnings(parseSongRig(options.rig), config.rigLibrary, parseSections(options.sections)));
      const rigTempo = config.rigLibrary ? rigTempoPlan(readRigTempo(options.rigTempo), config.rigLibrary) : null;
      const tempoOnStart = rigTempo?.gpTempo ?? config.tempoOnStart;
      const tempoChannel = rigTempo?.gpChannel ?? config.tempoChannel;
      const clock = rigTempo?.clock ?? options.clock === true;
      if (!config.outputName && !config.tempoOnStart && needsPerformanceMidi({ hasCues: false, clock, tempoOnStart, timecode: config.timecode })) {
        warnings.push("This song sends MIDI timing but has no saved MIDI output. Select and arm the intended output before performing.");
      }
      const raw = song.settings[":bpm"];
      const bpm = raw ? Number(raw) : 120;
      if (!raw) warnings.push("No saved BPM; playback defaults to 120. Confirm the recording tempo.");
      // Earlier builds saved 120 for songs that were never given a tempo. Such a tempo has no source and is only a guess.
      else if (raw === "120" && !readTempoSource(options)) warnings.push("BPM may be the old 120 default. Open the song to detect it, or confirm the tempo.");
      if (!options.analysis) warnings.push("Song not analysed yet. Open it once so its tempo, key and parts are worked out.");
      if (!Number.isFinite(bpm) || bpm < 30 || bpm > 300) errors.push("Saved BPM must be between 30 and 300.");
      // The pedal is sent the tempo the song plays at, so the tempo range applies to the BPM times the saved speed.
      const speed = clampSpeed(options as Record<string, unknown>);
      let rhythmBpm: number | null = null;
      try {
        rhythmBpm = currentRhythmAutomation({ key: id, title: song.title, duration: song.duration, settings: song.settings })?.draft.bpm ?? null;
      } catch {
        /* Song-cue validation reports malformed plans below. */
      }
      const played = effectiveBpm(rhythmBpm ?? bpm, speed.rate);
      if (Number.isFinite(played) && tempoOnStart && (played < 40 || played > 300))
        errors.push(`At ${Math.round(speed.rate * 100)}% this song plays at ${Math.round(played)} BPM; automatic pedal tempo requires 40–300 BPM.`);
      const changed = speed.rate !== 1 || speed.semitones !== 0 || speed.cents !== 0;
      // The first song renders as it loads and the second is the one the set prepares next, so a render that is not ready for either is
      // a warning. Later songs are prepared in turn and are only noted, so the warnings stay for what needs doing.
      if (changed && config.renderReady && !config.renderReady(id)) {
        const text = "Its speed or pitch is not rendered in advance yet. It plays at its own speed until the render is ready.";
        if (entry <= 1) warnings.push(text);
        else notes.push(text);
      }
      if (!rigTempo && tempoOnStart && options.clock)
        warnings.push("Saved continuous clock is enabled alongside automatic tempo. Disable continuous clock for this setup.");
      // Every playable track, split stems and imported tracks alike. The source is a mix of them, not a track of its own.
      // In player order: the first one plays first, and its length is the one the song is checked against.
      const extras = new Set(extraKeysIn(options));
      const playable = song.audio.filter((a) => trackKindOf(a) !== "source" && !extras.has(trackKey(a)));
      const byKey = new Map(playable.map((a) => [trackKey(a), a]));
      const tracks = playable.length ? orderedKeys([...byKey.keys()]).map((key) => byKey.get(key)!) : song.audio;
      if (!tracks.length) errors.push("Song has no playable audio tracks.");
      const duration = tracks.length ? tracks[0].frames / tracks[0].sampleRate : 0;
      const band = parseBandSettings(options.band);
      const parts = Number(band.parts.drums) + Number(band.parts.bass);
      const variants = band.liveVariants ? variantExtraBytes(duration, parts) : 0;
      const originalBytes = song.audio.filter((audio) => !extras.has(trackKey(audio)))
        .reduce((total, audio) => total + audio.frames * audio.channels * Float32Array.BYTES_PER_ELEMENT, 0);
      // A song saved at another speed or pitch is rendered as it is prepared, and the render plays beside the decoded tracks it came from.
      const render = changed ? tracks.reduce((total, audio) => total + audio.frames * audio.channels * Float32Array.BYTES_PER_ELEMENT, 0) / speed.rate : 0;
      memory[entry] = { audio: originalBytes, render: Math.round(render), variants };
      if (variants) notes.push(`Live band changes add about ${Math.round(variants / 1_000_000)} MB of decoded audio.`);
      if (Math.max(...tracks.map((a) => a.frames / a.sampleRate)) - Math.min(...tracks.map((a) => a.frames / a.sampleRate)) > 0.05)
        warnings.push("Playback tracks have different lengths; check the end of this song.");
      // The chart and the MIDI file are checked together, because the file's messages play beside the chart's.
      const trigger = config.songs?.find((entry) => entry.id === id)?.trigger;
      if (config.songs && trigger) {
        const clashes = triggerClashes(config.songs, id);
        if (clashes.length)
          warnings.push(
            `Its MIDI trigger is also used by ${clashes.map((other) => other.title).join(", ")}. The first song in the library loads for that message.`,
          );
        const bound = bindingClaiming(trigger, config.bindings ?? []);
        if (bound) warnings.push(`A remote action answers its MIDI trigger (${describeBinding(bound)}), so the song does not load from it.`);
      }
      const cued = songCues(song.settings[""] || "", config.macros ?? [], midiFileFromOptions(options), {
        duration,
        settings: song.settings,
        rhythmControls: config.rhythmControls,
        rigTempo,
      });
      if (cued.error) errors.push(`${cued.part === "midi-file" ? "MIDI file" : "Chart"} cannot play: ${cued.error}`);
      else {
        const settings = savedPreparation(song.settings, config.preparationDefaults ?? PREPARATION_DEFAULTS);
        const start = trimRange(duration, options)?.start ?? 0;
        const lead = resolveLeadIn(
          { countInBars: "", startDelay: "", preRollBeats: ownLeadIn("preRollBeats", options.preRollBeats) },
          config.leadInDefaults ?? LEAD_IN_DEFAULTS,
        );
        const playbackStart = preRollStart(start, lead.preRollBeats, bpm);
        const report = midiPreflight(cued.cues, {
          duration,
          clock,
          rigTempo,
          tempoChannel: tempoOnStart ? tempoChannel : undefined,
          outputName: config.outputName,
          pedals: config.pedals,
          presetNames: config.presetNames,
          manualPresets: config.manualPresets,
          routed: cued.routed,
          destinations: config.destinations,
          sections: parseSections(options.sections),
          range: trimRange(duration, options),
          preparation: settings,
          playbackStart,
          bpm,
          beats: typeof options.beats === "number" ? options.beats : 4,
          firstBeat: typeof options.firstBeat === "number" ? options.firstBeat : 0,
        });
        warnings.push(...report.warnings.map((i) => i.text));
        advice.push(...report.advice.map((i) => i.text));
        // A bench test is evidence for the setup it names, so a passed one is a note and a failed or outdated one a warning, never an error.
        const bench = config.benchResults?.(id) ?? [];
        if (bench.length) {
          const { sheet } = buildCueSheet({
            song: song.title, bpm, beatsPerBar: songCountIn(song.settings, config.leadInDefaults).beatsPerBar,
            firstBeatSec: typeof options.firstBeat === "number" ? options.firstBeat : 0, clock: false, clockFollowsBeats: false,
            cues: cued.cues, sections: parseSections(options.sections), pedals: [],
          });
          const line = rc10rBenchLine(bench, sheet);
          if (line) (line.ok ? notes : warnings).push(`RC-10R: ${line.text}.`);
        }
        if (config.rc10rReading && choosesPedalDrums(song.settings[":options"])) {
          const saved = (options.rhythmAutomation as { controls?: Partial<RhythmControls> } | undefined)?.controls;
          const checks = rc10rSettingChecks(config.rc10rReading, songRc10rExpectations([saved, config.rhythmControls], cued.cues)) ?? [];
          for (const check of checks.filter((item) => !item.ok))
            warnings.push(`RC-10R: ${check.label} is ${check.pedal} on the pedal; this song sends ${check.app}.`);
        }
        try {
          // An invalid tempo already has its own actionable error above. Do not encode it as MIDI.
          const tempo =
            tempoOnStart && Number.isFinite(played) && played >= 40 && played <= 300 ? pedalTempoMessages(played, tempoChannel) : null;
          const plan = preparationSequence({
            cues: expandSectionCues(cued.cues, parseSections(options.sections)),
            position: playbackStart,
            requestedPosition: start,
            start,
            settings,
            triggers: config.pedals.flatMap((pedal) => pedal.triggers ?? []),
            history: new PreparationHistory(),
            pedalChannel: config.tempoChannel,
            tempo,
          });
          if (!settings.enabled && plan.skipped.length) warnings.push("Before song preparation is disabled; its commands will be skipped.");
          if (settings.enabled) {
            preparation = plan;
            warnings.push(...preparationPreflight(plan, config.pedals).map((issue) => issue.text));
          }
          if (!errors.length) joinSide = sideOfJoin(entry, song.title, song, options, cued.cues, settings.enabled ? plan : null, {
            duration,
            rate: speed.rate,
            leadInDefaults: config.leadInDefaults ?? LEAD_IN_DEFAULTS,
            clock: clock || config.timecode === true,
            override: config.overrides?.[entry] ?? null,
          });
        } catch (reason) {
          errors.push(`Before song cannot prepare: ${reason instanceof Error ? reason.message : String(reason)}`);
        }
      }
    }
    return {
      entry: entry + 1,
      id,
      title: song?.title ?? "Missing song",
      errors,
      warnings,
      advice,
      notes,
      ...(preparation ? { preparation } : {}),
      ...(joinSide && !errors.length ? { joinSide } : {}),
    };
  });
  pairMemory(Array.from({ length: checks.length }, (_, i) => memory[i])).forEach((pair, i) => {
    if (!pair) return;
    (pair.over ? checks[i].warnings : checks[i].notes).push(pairNote(pair));
    checks[i].memory = pair;
  });
  // Songs that chose RC-10R drums play their fallback when the cues are off. One warning counts them, on the first entry.
  if (config.cuesArmed === false && checks.length > 0) {
    const chosen = checks.filter((check) => choosesPedalDrums(byId.get(check.id)?.song?.settings[":options"])).length;
    if (chosen > 0) checks[0].warnings.push(pedalDrumsOffWarning(chosen));
  }
  // The RC-10R reading is the same for every song, so whether it exists and how old it is is said once, on the first entry.
  if (config.rc10rReading !== undefined && checks.length > 0) {
    const pedalSongs = checks.some((check) => choosesPedalDrums(byId.get(check.id)?.song?.settings[":options"]));
    const readAt = config.rc10rReading ? Date.parse(config.rc10rReading.readAt) : NaN;
    if (pedalSongs && !config.rc10rReading?.reading.system)
      checks[0].advice.push("Read the RC-10R (MIDI → RC-10R pedal → Read) so Check playlist can compare its settings with the songs.");
    else if (pedalSongs && Number.isFinite(readAt) && (config.now ?? Date.now()) - readAt > RC10R_READING_STALE_MS)
      checks[0].notes.push(
        `The RC-10R settings were last read on ${new Date(readAt).toLocaleDateString()}. Read the pedal again if it was changed since.`,
      );
  }
  // The pedal's settings are the same for every song, so they are reported once, on the first entry.
  if (config.rig && checks.length > 0) {
    for (const issue of rigCheck({ ...config.rig, appClock: anyClock })) {
      const text = `Pedal settings: ${issue.text}`;
      (issue.level === "error" ? checks[0].errors : issue.level === "warning" ? checks[0].warnings : checks[0].advice).push(text);
    }
  }
  return checks;
}
