// The band pipeline (spec 50, commit 5b): generates the drum and bass notes of a song, then renders the parts the request asks for. Pure:
// the band worker calls these with the decoded samples, and the tests call them with stub samples. The same request, with the same seed,
// gives the same audio.

import { BAND_PARTS, type BandPart, type BandSettings, type DrumPattern, type PartToggles, type SectionPlan } from "./arrangement";
import { monoSum, onsetStrength, type BeatGrid } from "./beat-grid";
import { BASS_NOTE_RANGES, bassRangeFor, endBeforeNext, generateBass } from "./bass";
import { countInOf } from "./count-in";
import type { BandKey } from "./bass-phrases";
import type { BassLineBeat } from "../analysis/bass-line";
import { doublesGuitarOctave, foundationDrumNotes, placeRecordedBass, recordedBassNotes, recordedDrumNotes, recordedSpans, useRecordedParts } from "./recorded-parts";
import { partSources, type PartSources } from "./part-sources";
import { drumHits, followDrummer, onsetTimes, type DrumHits } from "./drummer-timing";
import { isBasicDrumPattern, transcribeDrums, type LearnedDrumsReport, type LearnedSection } from "./drum-transcribe";
import { generateDrums } from "./drums";
import { ENDING_TAIL, HOLD_BARS, SLOW_TEMPO } from "./ending";
import { beatLevelsDb, followFeel, type Feel } from "./feel";
import type { ChordAtBeat } from "./harmony";
import { humanise } from "./humanise";
import { generateKeys } from "./keys";
import { loudnessOf, matchLoudness, STEM_SILENT_LUFS, targetLoudness, type LevelKind, type LevelReport, type PartLevels } from "./level";
import type { NoteEvent } from "./note";
import { RENDER_RATE, renderPart } from "./render";
import { addRoom } from "./room";
import type { SampleSet } from "./samples";
import { keepLockedNotes } from "./section-lock";
import { generateSynth } from "./synth-notes";
import { renderSynth } from "./synth";
import { barBeats, barStarts, beatSpan } from "./timing";
import { variantPlans, variantNotes, type RenderedVariant } from "./live-variants";
import { EXIT_TAIL, WRAP_TAIL, vampBars, withoutVamps, type VampBar } from "./vamp";
import type { PcmAudio } from "../types";
import type { Section } from "../performance/sections";

/**
 * The audio that follow-my-playing reads, and the name the panel shows for it ("guitar", "piano", "other" or "mix"). Only the mono sum
 * is sent to the worker, so the client sums it before it posts the request.
 */
export interface BandFollow {
  source: string;
  audio: PcmAudio;
}

/** Everything a job needs. It is plain data, so it can be sent to the worker as it is. */
export interface BandRequest {
  grid: BeatGrid;
  harmony: ChordAtBeat[];
  plans: SectionPlan[];
  settings: BandSettings;
  seed: number;
  /** The song's length in frames at RENDER_RATE. The parts are rendered to exactly this length. */
  lengthFrames: number;
  /**
   * The song's keys, in song seconds, covering the song (one entry when it has one key). The bass keeps its fills in them. An empty list
   * means no key is known, and the fills use the chord's own scale.
   */
  keys: BandKey[];
  /** The song's trim end in seconds, when it has one. The ending goes on the last full bar before it (ending.ts). */
  trimEnd?: number;
  parts: PartToggles;
  /** Where the worker fetches each sample file, by its path in map.json. */
  sampleUrls: Record<string, string>;
  /** The stem that follow-my-playing reads, when the setting is on. */
  follow?: BandFollow;
  /**
   * The song's source mix, mono (a plain average, not scaled). Its beat levels decide stops and hits when follow-my-playing is on, and its
   * loudness is the level the generated parts are set to (level.ts).
   */
  mix?: PcmAudio;
  /**
   * The original drums and bass stems, mono, when the split has them. A generated part is matched to its stem's loudness, and to the song
   * less an offset when there is no stem.
   */
  originals?: Partial<Record<BandPart, PcmAudio>>;
  bassReading?: readonly BassLineBeat[];
  /** The times sung lines start, in song seconds, from the chart's lyric lines. A phrase end with a sung pickup has no turnaround (spec 255). */
  vocals?: number[];
}

/** What follow-my-playing did for a render: which source it read, and whether the parts were made to follow it. */
export interface FollowReport {
  source: string;
  following: boolean;
}

/** The steps a job reports, in order. */
export type BandStage = "loading" | "generating" | "rendering";

export interface BandResult {
  /** Present only for the parts the request asked for. */
  drums?: PcmAudio;
  bass?: PcmAudio;
  keys?: PcmAudio;
  synth?: PcmAudio;
  notes: BandNoteSet;
  /** Present when follow-my-playing was on for the request. */
  follow?: FollowReport;
  learnedDrums?: LearnedDrumsReport[];
  /** Where each bar of the drums and bass came from (spec 249). */
  sources?: PartSources;
  detectedStops?: number[];
  /** How far under the song each generated part was set. Present for the parts that were matched. */
  levels?: PartLevels;
  /**
   * The drummer's count (count-in.ts), rendered like the drums and set to their level, when the settings ask for one. `start` is the song time
   * its first frame plays at: negative when the song has no room before its first downbeat, so the session plays it ahead of the song.
   */
  countIn?: { audio: PcmAudio; start: number };
  /**
   * The exit bar of each vamp, by section id (vamp.ts): the vamp's last bar with the fill and lead-in into the next section, rendered like the
   * parts it replaces and set to their level. `from` and `to` are the song times of the bar it takes the place of on the last pass.
   */
  exits?: Record<string, { from: number; to: number } & Partial<Record<BandPart, PcmAudio>>>;
  variants?: Record<RenderedVariant, BandResult>;
}

/** A span of the song, in seconds. */
export interface PreviewWindow {
  start: number;
  end: number;
}

export type BandNoteSet = { drums: NoteEvent[]; bass: NoteEvent[]; keys?: NoteEvent[]; synth?: NoteEvent[] };

interface Generated {
  notes: BandNoteSet;
  follow?: FollowReport;
  learnedDrums?: LearnedDrumsReport[];
  sources?: PartSources;
  detectedStops?: number[];
  /** The notes of the song as if its vamps were ordinary sections, when it has vamps: their exit bars are cut from these. */
  exitNotes?: BandNoteSet;
  kicks?: NoteEvent[];
  exitKicks?: NoteEvent[];
}

/**
 * The feel of the request, from its follow stem, or none. In auto a song whose sections repeat no clear accents is not followed, and the
 * report says so. The onset is read here, in the worker, so the window never does it.
 */
function feelFor(request: BandRequest): { feel?: Feel; follow?: FollowReport } {
  const { follow, settings } = request;
  if (!follow || !settings.followPlaying) return {};
  // The follow audio and the mix reach the worker as plain averages, so they are scaled to a peak of 1 here, as the beat tracker reads them.
  const followMono = { sampleRate: follow.audio.sampleRate, channels: [monoSum([follow.audio])] };
  const onset = onsetStrength([followMono], follow.audio.sampleRate);
  const mix = request.mix ?? followMono;
  const levelDb = beatLevelsDb(monoSum([mix]), mix.sampleRate, request.grid);
  const { feel } = followFeel(onset, request.grid, request.plans, settings.followSource === "auto", levelDb);
  return { feel: feel ?? undefined, follow: { source: follow.source, following: feel !== null } };
}

interface OriginalDrummer {
  hits?: DrumHits;
  sections?: LearnedSection[];
  recordedDrums?: NoteEvent[];
  recordedBass?: NoteEvent[];
  basicDrums?: true;
}

function originalDrummer(request: BandRequest): OriginalDrummer {
  const { settings, originals, parts, grid, plans } = request;
  const original: OriginalDrummer = {};
  const patterns = new Set(plans.filter((plan) => plan.play.drums).map((plan) => plan.drumPattern ?? settings.drumPattern));
  const learning = patterns.has("original");
  const readsRecording = patterns.has("auto") || patterns.has("performance");
  const drumStem = originals?.drums;
  if (drumStem && (learning || settings.followDrummer || readsRecording) && loudnessOf(drumStem) > STEM_SILENT_LUFS) {
    original.hits = drumHits(drumStem);
    if (learning) original.sections = transcribeDrums(original.hits, grid, plans);
    if (readsRecording) original.recordedDrums = recordedDrumNotes(original.hits);
    if (patterns.has("auto") && isBasicDrumPattern(original.hits, grid, plans)) original.basicDrums = true;
  }
  if (parts.bass && (settings.bassFrom === "auto" || settings.bassFrom === "performance") && originals?.bass) {
    const bass = recordedBassNotes(originals.bass, grid.beats, request.bassReading);
    const guitar = request.follow?.source === "guitar" && settings.bassFrom === "auto" && bass.length >= 12
      ? recordedBassNotes(request.follow.audio) : [];
    if (settings.bassFrom === "performance") {
      original.recordedBass = bass;
    } else if (bass.length >= 4 && bass.reduce((seconds, note) => seconds + note.duration, 0) >= request.lengthFrames / RENDER_RATE * 0.05 &&
      !doublesGuitarOctave(bass, guitar)) {
      original.recordedBass = placeRecordedBass(bass, BASS_NOTE_RANGES[bassRangeFor(settings, request.keys).range]);
    }
  }
  return original;
}

/**
 * The notes of the parts the request asks for, humanised (humanise.ts). Drums are always generated, even when only the bass is wanted,
 * because the bass locks to the kick; the bass locks to the drums as generated, before humanising. Drums that were not asked for are not
 * returned.
 */
function generate(request: BandRequest, original = originalDrummer(request), densityOffset = 0): Generated {
  const { feel, follow } = feelFor(request);
  const { grid, plans, settings, seed } = request;
  const drums = generateDrums(grid, plans, settings, seed, feel, request.trimEnd, original.sections, densityOffset, request.vocals);
  const report: LearnedDrumsReport[] = [];
  const learned = new Set<number>();
  const originalPattern = new Set<number>();
  plans.forEach((plan, i) => {
    if (!plan.play.drums || (plan.drumPattern ?? settings.drumPattern) !== "original") return;
    originalPattern.add(i);
    const section = original.sections?.[i];
    if (section?.groove) learned.add(i);
    report.push({ start: plan.start, confidence: section?.confidence ?? 0, learned: learned.has(i), ...(section?.groove && section.hats ? { hats: section.hats } : {}) });
  });
  const simple = foundationDrumNotes(request, original.basicDrums ? original.hits?.kick : undefined);
  const takesDrums = (pattern: DrumPattern) => pattern === "performance" || (pattern === "auto" && !original.basicDrums);
  const takesSimple = (pattern: DrumPattern) => pattern === "beat" || pattern === "build" || (pattern === "auto" && original.basicDrums === true);
  const arrangeDrums = (notes: NoteEvent[]) => {
    const recorded = useRecordedParts(request, "drums", notes, original.recordedDrums ?? [], takesDrums);
    return useRecordedParts(request, "drums", recorded, simple, takesSimple);
  };
  const kicks = arrangeDrums(drums);
  const bass = request.parts.bass ? generateBass(grid, request.harmony, plans, settings, kicks, seed, feel, request.trimEnd, request.keys, request.vocals) : [];
  const humanDrums = humanise(drums, "drums", grid, plans, settings.humanise, seed, learned.size ? learned : undefined, settings.engine);
  const humanBass = humanise(bass, "bass", grid, plans, settings.humanise, seed);
  const snapped = settings.followDrummer && original.hits ? followDrummer(humanDrums, humanBass, onsetTimes(original.hits)) : { drums: humanDrums, bass: humanBass };
  const drumNotes = arrangeDrums(snapped.drums);
  const bassNotes = endBeforeNext(original.recordedBass ? useRecordedParts(request, "bass", snapped.bass, original.recordedBass) : snapped.bass);
  const notes: BandNoteSet = { drums: request.parts.drums ? drumNotes : [], bass: bassNotes };
  if (request.parts.keys) notes.keys = generateKeys(grid, request.harmony, plans, settings, seed, feel, request.trimEnd);
  if (request.parts.synth) notes.synth = generateSynth(grid, request.harmony, plans, settings, seed, feel, request.trimEnd);
  const result: Generated = { notes: keepLockedNotes(notes, plans), follow, ...(settings.bassSound === "synth" ? { kicks: keepLockedNotes({ drums: drumNotes, bass: [] }, plans).drums } : {}) };
  if (request.parts.drums && report.length) result.learnedDrums = report;
  // Where each bar came from (spec 249), from the same choices that made the notes.
  const sources: PartSources = {};
  if (request.parts.drums) {
    sources.drums = partSources(request, "drums", {
      take: original.recordedDrums?.length ? recordedSpans(request, "drums", takesDrums) : [],
      simple: simple.length ? recordedSpans(request, "drums", takesSimple) : [],
      basicFromTake: original.basicDrums === true && !!original.hits?.kick,
      original: originalPattern,
      learned,
    });
  }
  if (request.parts.bass) sources.bass = partSources(request, "bass", { take: original.recordedBass?.length ? recordedSpans(request, "bass") : [] });
  if (sources.drums?.length || sources.bass?.length) result.sources = sources;
  if (feel?.stops.size) result.detectedStops = [...feel.stops].map((beat) => grid.beats[beat]).filter(Number.isFinite);
  // A song with vamps is generated a second time with them as ordinary sections, which gives each vamp's exit bar its fill and lead-in.
  if (vampBars(grid, plans).length > 0) {
    const exit = generate({ ...request, plans: withoutVamps(plans) }, original, densityOffset);
    result.exitNotes = exit.notes;
    result.exitKicks = exit.kicks;
  }
  return result;
}

/**
 * Sets one rendered part to the song's level: its original stem's loudness, or the song less the kind's offset. A part that cannot be
 * measured, or a song with no measurable loudness, is returned as it is with no report.
 */
function levelPart(kind: LevelKind, audio: PcmAudio, request: BandRequest, songLufs: number): { audio: PcmAudio; report?: LevelReport } {
  const { mix } = request;
  if (!mix || !Number.isFinite(songLufs)) return { audio };
  const target = targetLoudness(kind, mix, request.originals?.[kind], songLufs);
  const match = matchLoudness(audio, target);
  if (!Number.isFinite(match.lufs)) return { audio };
  return { audio: match.audio, report: { gainDb: match.gainDb, belowSongDb: songLufs - match.lufs, limitedByPeak: match.limitedByPeak } };
}

/**
 * How long the rendered parts are. A hold, three hits or a slow ending play past the song's own end, so the parts grow to fit them: a
 * hold or three hits by at most HOLD_BARS bars, and a slow ending by the bars it slows over as well. Other endings keep the song's length.
 */
export function renderLength(request: BandRequest, notes: BandNoteSet): number {
  const { kind, bars } = request.settings.ending;
  if (kind === "hit" || kind === "none") return request.lengthFrames;
  const all = [...notes.drums.map((note) => ({ ...note, duration: Math.max(note.duration, ENDING_TAIL) })), ...notes.bass, ...(notes.keys ?? []), ...(notes.synth ?? [])];
  const latest = all.reduce((end, note) => Math.max(end, note.time + note.duration), 0);
  const wanted = Math.max(request.lengthFrames, Math.ceil(latest * RENDER_RATE));
  const beats = request.grid.beats;
  if (beats.length < 2) return request.lengthFrames;
  const bar = barBeats(request.grid) * (beats[beats.length - 1] - beats[beats.length - 2]);
  // A slow ending's bars are stretched to the slowest tempo at most, and so is the hold after them.
  const allowed = kind === "slow" ? ((bars ?? 1) + HOLD_BARS) / SLOW_TEMPO + 1 : HOLD_BARS;
  return Math.min(wanted, request.lengthFrames + Math.ceil(allowed * bar * RENDER_RATE));
}

/** Whether a tone chain has a space block that is on: the performer chose their own room, so the built-in one is skipped. */
function hasOwnSpace(tone: BandSettings["drumTone"]): boolean {
  return tone.kind === "chain" && tone.blocks.some((block) => block.role === "space" && block.on);
}

function renderSound(kind: BandPart, notes: readonly NoteEvent[], request: BandRequest, samples: SampleSet, frames: number, kicks?: readonly NoteEvent[]): PcmAudio {
  const { settings, seed } = request;
  if (kind === "synth" || (kind === "bass" && settings.bassSound === "synth")) {
    return renderSynth(notes, frames, {
      rate: RENDER_RATE, seed, preset: settings.synthPreset ?? "warm",
      ...(kind === "bass" ? { bass: settings.synthBass ?? "sub", kicks } : {}),
    });
  }
  return renderPart(notes, kind, samples, frames, RENDER_RATE).audio;
}

function render(request: BandRequest, generated: Generated, samples: SampleSet, songFrames: number, onStage?: (stage: BandStage) => void, normalLevels?: PartLevels): BandResult {
  onStage?.("rendering");
  const lengthFrames = Math.max(songFrames, renderLength(request, generated.notes));
  const { notes } = generated;
  const result: BandResult = generated.follow ? { notes, follow: generated.follow } : { notes };
  if (generated.learnedDrums) result.learnedDrums = generated.learnedDrums;
  if (generated.sources) result.sources = generated.sources;
  if (generated.detectedStops) result.detectedStops = generated.detectedStops;
  const songLufs = request.mix ? loudnessOf(request.mix) : -Infinity;
  const levels: PartLevels = {};
  const vamps = vampBars(request.grid, request.plans);
  for (const kind of BAND_PARTS) {
    if (!request.parts[kind]) continue;
    const dry = renderSound(kind, notes[kind] ?? [], request, samples, lengthFrames, generated.kicks);
    // The ring of a vamp's last bar carries on into its start, so the loop point has no cut.
    if (kind === "drums") for (const bar of vamps) wrapTail(dry, notes.drums, bar, samples);
    const rendered = kind === "drums" && !hasOwnSpace(request.settings.drumTone) ? addRoom(dry, samples.room, Math.min(1, request.settings.drumRoom * (samples.roomScale ?? 1))) : dry;
    const leveled = normalLevels ? { audio: withGain(rendered, normalLevels[kind]?.gainDb ?? 0), report: normalLevels[kind] } : levelPart(kind, rendered, request, songLufs);
    result[kind] = leveled.audio;
    if (leveled.report) levels[kind] = leveled.report;
  }
  if (BAND_PARTS.some((part) => levels[part])) result.levels = levels;
  const count = request.parts.drums ? renderCountIn(request, samples, levels.drums?.gainDb ?? 0) : undefined;
  if (count) result.countIn = count;
  if (generated.exitNotes && vamps.length > 0) result.exits = renderExits(request, generated.exitNotes, vamps, samples, levels, generated.exitKicks);
  return result;
}

/** Adds `source` into `audio` from frame `at`, as far as `audio` reaches. */
function addInto(audio: PcmAudio, source: PcmAudio, at: number, frames: number): void {
  audio.channels.forEach((channel, c) => {
    const from = source.channels[Math.min(c, source.channels.length - 1)];
    for (let i = 0; i < frames && at + i < channel.length && i < from.length; i++) channel[at + i] += from[i];
  });
}

/** The notes that start in [from, to), moved so the span starts at 0. */
function notesInBar(notes: readonly NoteEvent[], from: number, to: number): NoteEvent[] {
  return notes.filter((note) => note.time >= from && note.time < to).map((note) => ({ ...note, time: note.time - from }));
}

/**
 * Mixes WRAP_TAIL seconds of the ring that follows a vamp's last bar into the vamp's start. The tail comes from the last bar's own notes, not
 * from the audio after the vamp, which holds the next section's crash.
 */
function wrapTail(dry: PcmAudio, notes: readonly NoteEvent[], bar: VampBar, samples: SampleSet): void {
  const barFrames = Math.round((bar.to - bar.from) * RENDER_RATE);
  const tailFrames = Math.round(WRAP_TAIL * RENDER_RATE);
  const ring = renderPart(notesInBar(notes, bar.from, bar.to), "drums", samples, barFrames + tailFrames, RENDER_RATE).audio;
  const tail: PcmAudio = { sampleRate: RENDER_RATE, channels: ring.channels.map((channel) => channel.slice(barFrames)) };
  addInto(dry, tail, Math.round(bar.start * RENDER_RATE), tailFrames);
}

/** Each vamp's exit bar, rendered like its part and set to the part's level. The drums get the room too. */
function renderExits(
  request: BandRequest,
  notes: BandNoteSet,
  vamps: readonly VampBar[],
  samples: SampleSet,
  levels: PartLevels,
  kicks?: readonly NoteEvent[],
): NonNullable<BandResult["exits"]> {
  const exits: NonNullable<BandResult["exits"]> = {};
  for (const bar of vamps) {
    const frames = Math.round((bar.to - bar.from + EXIT_TAIL) * RENDER_RATE);
    const exit: NonNullable<BandResult["exits"]>[string] = { from: bar.from, to: bar.to };
    for (const kind of BAND_PARTS) {
      // Synth notes hold across bar boundaries and are the same on the loop and its exit.
      if (!request.parts[kind] || kind === "synth") continue;
      const dry = renderSound(kind, notesInBar(notes[kind] ?? [], bar.from, bar.to), request, samples, frames,
        kicks ? notesInBar(kicks, bar.from, bar.to) : undefined);
      const rendered = kind === "drums" && !hasOwnSpace(request.settings.drumTone) ? addRoom(dry, samples.room, Math.min(1, request.settings.drumRoom * (samples.roomScale ?? 1))) : dry;
      exit[kind] = withGain(rendered, levels[kind]?.gainDb ?? 0);
    }
    exits[bar.sectionId] = exit;
  }
  return exits;
}

/** Scales every channel of a buffer by `gainDb`. The count is short, so a copy is cheap. */
function withGain(audio: PcmAudio, gainDb: number): PcmAudio {
  const gain = 10 ** (gainDb / 20);
  return { sampleRate: audio.sampleRate, channels: audio.channels.map((channel) => channel.map((value) => value * gain)) };
}

/** The drummer's count as audio: the drums' own render, room and level, so it sits with them. Undefined when the song has no count. */
function renderCountIn(request: BandRequest, samples: SampleSet, drumsGainDb: number): BandResult["countIn"] {
  const count = countInOf(request.grid, request.settings.countIn);
  if (!count) return undefined;
  const dry = renderPart(count.notes, "drums", samples, Math.ceil(count.length * RENDER_RATE), RENDER_RATE).audio;
  const rendered = hasOwnSpace(request.settings.drumTone) ? dry : addRoom(dry, samples.room, Math.min(1, request.settings.drumRoom * (samples.roomScale ?? 1)));
  return { audio: withGain(rendered, drumsGainDb), start: count.start };
}

/** Generates and renders the whole song's parts. `onStage` is told when each step starts. */
export function runBandJob(request: BandRequest, samples: SampleSet, onStage?: (stage: BandStage) => void): BandResult {
  onStage?.("generating");
  const original = originalDrummer(request);
  const normal = generate(request, original);
  const result = render(request, normal, samples, request.lengthFrames, onStage);
  if (request.settings.liveVariants) {
    const make = (variant: RenderedVariant): BandResult => {
      const plans = variantPlans(request.plans, variant);
      const settings = { ...request.settings, ghostNotes: variant === "soft" ? false : request.settings.ghostNotes, countIn: { ...request.settings.countIn, bars: 0 as const } };
      const using = { ...request, plans, settings };
      const alternative = generate(using, original, variant === "lift" ? 0.2 : -0.2);
      const notes = keepLockedNotes(variantNotes(variant, request.grid, request.plans, normal.notes, alternative.notes), request.plans);
      const exitNotes = normal.exitNotes && alternative.exitNotes
        ? variantNotes(variant, request.grid, request.plans, normal.exitNotes, alternative.exitNotes)
        : undefined;
      return render(using, { ...alternative, notes, exitNotes }, samples, request.lengthFrames, undefined, result.levels ?? {});
    };
    result.variants = { lift: make("lift"), soft: make("soft") };
  }
  return result;
}

/**
 * The span a preview covers: from `fromTime`, for `bars` bars of the grid. The end is the start of the bar after the last one, so a
 * preview that starts on a downbeat is exactly `bars` bars long. Past the last beat the grid's last beat interval is extended.
 */
export function previewWindow(grid: BeatGrid, fromTime: number, bars: number): PreviewWindow {
  const beats = grid.beats;
  if (beats.length === 0) return { start: fromTime, end: fromTime };
  let first = beats.findIndex((time) => time >= fromTime);
  if (first < 0) first = beats.length;
  const starts = barStarts(grid);
  const startBar = starts.indexOf(first);
  const lastBar = starts.length - 1;
  const endBar = startBar + bars;
  const endBeat = startBar < 0 ? first + bars * barBeats(grid)
    : starts[endBar] ?? starts[lastBar] + (endBar - lastBar) * barBeats(grid);
  if (endBeat < beats.length) return { start: fromTime, end: beats[endBeat] };
  const last = beats.length - 1;
  return { start: fromTime, end: beats[last] + (endBeat - last) * beatSpan(beats, last) };
}

/** The most bars one preview renders, so a long section does not take minutes. */
export const MAX_PREVIEW_BARS = 32;

/** How much of a section a preview plays: all of it, or the first 4 or 8 bars. */
export type PreviewLength = "whole" | 4 | 8;

/**
 * The bars a preview of a section covers. A whole section runs to the next section's start, and the last section to the song's end
 * (`songEnd`, or its own end when not given). The result is at least 1 and at most MAX_PREVIEW_BARS. 4 and 8 are used as asked.
 */
export function sectionPreviewBars(grid: BeatGrid, sections: readonly Section[], index: number, length: PreviewLength, songEnd?: number): number {
  if (length !== "whole") return Math.min(length, MAX_PREVIEW_BARS);
  const section = sections[index];
  if (!section) return 1;
  const end = sections[index + 1]?.start ?? songEnd ?? section.end;
  const barSeconds = (barBeats(grid) * 60) / grid.bpm;
  const bars = Math.round((end - section.start) / barSeconds);
  return Math.min(MAX_PREVIEW_BARS, Math.max(1, Number.isFinite(bars) ? bars : 1));
}

/** A copy of the audio from frame `from` for `frames` frames. Past the end of the audio is silence. */
function sliceAudio(audio: PcmAudio, from: number, frames: number): PcmAudio {
  const channels = audio.channels.map((channel) => {
    const out = new Float32Array(frames);
    for (let i = 0; i < frames && from + i < channel.length; i++) out[i] = channel[from + i];
    return out;
  });
  return { sampleRate: audio.sampleRate, channels };
}

/**
 * Renders `bars` bars of the parts from `fromTime`, for listening before a song is saved. The whole song is rendered first, so the level
 * the parts are set to is the one Generate sets, and then the window is cut from it. The notes are the window's, moved so it starts at 0.
 */
export function runBandPreview(request: BandRequest, samples: SampleSet, fromTime: number, bars = 4, onStage?: (stage: BandStage) => void): BandResult {
  onStage?.("generating");
  const generated = generate(request);
  const { start, end: windowEnd } = previewWindow(request.grid, fromTime, bars);
  const end = Math.min(windowEnd, request.lengthFrames / RENDER_RATE);
  const frames = Math.max(1, Math.round((end - start) * RENDER_RATE));
  const from = Math.round(start * RENDER_RATE);
  const inWindow = (list: NoteEvent[]): NoteEvent[] =>
    list.filter((note) => note.time >= start && note.time < end).map((note) => ({ ...note, time: note.time - start }));
  const full = render(request, generated, samples, request.lengthFrames, onStage);
  const result: BandResult = { ...full, notes: { drums: inWindow(generated.notes.drums), bass: inWindow(generated.notes.bass) } };
  if (generated.notes.keys) result.notes.keys = inWindow(generated.notes.keys);
  if (generated.notes.synth) result.notes.synth = inWindow(generated.notes.synth);
  for (const part of BAND_PARTS) {
    if (full[part]) result[part] = sliceAudio(full[part], from, frames);
  }
  // A preview plays a window of the song, which has no count before it and no vamp to leave.
  delete result.countIn;
  delete result.exits;
  return result;
}

/**
 * Style changes use the song's full note plan but render only the loop and a short lead-in for note releases.
 * The loop is levelled against that passage, which also keeps the saved version comparable across styles.
 */
export function runStyleAudition(request: BandRequest, samples: SampleSet, start: number, end: number, onStage?: (stage: BandStage) => void): BandResult {
  onStage?.("generating");
  const { notes, kicks } = generate(request);
  onStage?.("rendering");
  const lead = Math.min(Math.max(0, start - 1.5), ...notes.bass
    .filter((note) => note.time < start && note.time + note.duration > start)
    .map((note) => note.time));
  const from = Math.round(lead * RENDER_RATE);
  const total = Math.max(1, Math.round(end * RENDER_RATE) - from);
  const skip = Math.round(start * RENDER_RATE) - from;
  const frames = Math.max(1, total - skip);
  const passage = (audio: PcmAudio) => sliceAudio(audio, Math.round(start * audio.sampleRate), Math.max(1, Math.round((end - start) * audio.sampleRate)));
  const mix = request.mix ? passage(request.mix) : undefined;
  const originals = {
    drums: request.originals?.drums ? passage(request.originals.drums) : undefined,
    bass: request.originals?.bass ? passage(request.originals.bass) : undefined,
  };
  const scoped = { ...request, mix, originals };
  const result: BandResult = { notes: { drums: [], bass: [] } };
  for (const kind of ["drums", "bass"] as const) {
    if (!request.parts[kind]) continue;
    const window = notesInBar(notes[kind], lead, end);
    const dry = renderSound(kind, window, request, samples, total, kicks && notesInBar(kicks, lead, end));
    const withRoom = kind === "drums" && !hasOwnSpace(request.settings.drumTone)
      ? addRoom(dry, samples.room, Math.min(1, request.settings.drumRoom * (samples.roomScale ?? 1))) : dry;
    result[kind] = levelPart(kind, sliceAudio(withRoom, skip, frames), scoped, mix ? loudnessOf(mix) : -Infinity).audio;
    result.notes[kind] = notesInBar(notes[kind], start, end);
  }
  return result;
}

/** The buffers of a result, so the worker can transfer them to the window instead of copying them. */
export function transferables(result: BandResult): ArrayBuffer[] {
  const exits = Object.values(result.exits ?? {}).flatMap((exit) => BAND_PARTS.map((part) => exit[part]));
  return [...BAND_PARTS.map((part) => result[part]), result.countIn?.audio, ...exits].flatMap((part) => (part ? part.channels.map((channel) => channel.buffer as ArrayBuffer) : [])).concat(Object.values(result.variants ?? {}).flatMap(transferables));
}
