import { BASS_LINE_CONFIDENT, yinPitch, type BassLineBeat } from "../analysis/bass-line";
import type { PcmAudio } from "../types";
import { isChorusName, WHOLE_SONG_ID, type DrumPattern } from "./arrangement";
import type { BandRequest } from "./band-job";
import type { DrumHits, DrumOnset } from "./drummer-timing";
import { endingBar } from "./ending";
import { marksByBar } from "./marks";
import { CLOSED_HAT, DRUM_DURATION, KICK, SIDE_STICK, SNARE, type NoteEvent } from "./note";
import { RENDER_RATE } from "./render";
import { barBeats, barEnd, barSpans, beatInBar, beatSpan, clampVelocity, planIndexAt, planOfBar } from "./timing";

const MIN_ACTIVITY = 10 ** (-58 / 20);
const FRAME_SECONDS = 0.02;
const BASS_MIN_FRAMES = 3;

const percentile90 = (levels: number[]): number => {
  levels.sort((a, b) => a - b);
  return levels[Math.floor(levels.length * 0.9)] ?? 0;
};

/** Keep the actual attack times. Compare coincident bands at their own scale to suppress quiet bleed from a louder piece. */
export function recordedDrumNotes(hits: DrumHits): NoteEvent[] {
  const attacks = (["kick", "mid", "high"] as const).flatMap((band) => {
    const reference = percentile90(hits[band].map((hit) => hit.peak));
    const pitch = band === "kick" ? KICK : band === "mid" ? SNARE : CLOSED_HAT;
    return reference > 0 ? hits[band].map(({ time, peak }) => ({ time, pitch, level: peak / reference })) : [];
  }).sort((a, b) => a.time - b.time);
  const notes: NoteEvent[] = [];
  for (let index = 0; index < attacks.length;) {
    let next = index + 1;
    while (next < attacks.length && attacks[next].time - attacks[index].time <= 0.012) next++;
    const group = attacks.slice(index, next);
    const strongest = Math.max(...group.map(({ level }) => level));
    for (const attack of group) {
      if (attack.level < strongest * 0.35) continue;
      const velocity = Math.round(90 + 3 * 20 * Math.log10(attack.level));
      notes.push({ time: attack.time, pitch: attack.pitch, velocity: clampVelocity(velocity), duration: DRUM_DURATION });
    }
    index = next;
  }
  return notes;
}

/** Read the bass in short frames so there can be more than one note, or a rest, inside a beat. */
export function recordedBassNotes(
  stem: PcmAudio,
  beats: readonly number[] = [],
  reading: readonly BassLineBeat[] = [],
): NoteEvent[] {
  const factor = Math.max(1, Math.round(stem.sampleRate / 2800));
  const rate = stem.sampleRate / factor;
  const mono = new Float32Array(Math.floor((stem.channels[0]?.length ?? 0) / factor));
  const lowPass = 1 - Math.exp(-2 * Math.PI * 400 / rate);
  let filtered = 0;
  for (let index = 0; index < mono.length; index++) {
    let sum = 0;
    for (const channel of stem.channels) {
      for (let sample = 0; sample < factor; sample++) sum += channel[index * factor + sample];
    }
    filtered += lowPass * (sum / (factor * stem.channels.length) - filtered);
    mono[index] = filtered;
  }
  const hop = Math.round(rate * FRAME_SECONDS);
  const levels: number[] = [];
  for (let start = 0; start + hop <= mono.length; start += hop) {
    let power = 0;
    for (let index = start; index < start + hop; index++) power += mono[index] ** 2;
    levels.push(Math.sqrt(power / hop));
  }
  const reference = percentile90([...levels]);
  const gate = Math.max(MIN_ACTIVITY, reference * 0.07);
  const notes: NoteEvent[] = [];
  let active: { pitch: number; start: number; peak: number } | undefined;
  let pending: { pitch: number; start: number; peak: number } | undefined;
  let gap = 0;
  let beat = 0;
  const seconds = (frame: number) => frame * hop / rate;
  const finish = (frame: number) => {
    if (active && frame - active.start >= BASS_MIN_FRAMES) {
      const velocity = Math.round(90 + 2.4 * 20 * Math.log10(active.peak / Math.max(reference, gate)));
      notes.push({ time: seconds(active.start), pitch: active.pitch, velocity: clampVelocity(velocity), duration: seconds(frame - active.start) });
    }
    active = undefined;
  };
  for (const [index, level] of levels.entries()) {
    const centre = index * hop + Math.floor(hop / 2);
    const window = mono.subarray(Math.max(0, centre - 2 * hop), Math.min(mono.length, centre + 2 * hop));
    const estimate = level >= gate * (active ? 0.65 : 1) ? yinPitch(window, rate) : null;
    const midi = estimate && estimate.aperiodicity <= 0.25 ? 69 + 12 * Math.log2(estimate.hz / 440) : null;
    const nearest = midi === null ? null : Math.round(midi);
    const time = seconds(index);
    while (beat + 1 < beats.length && beats[beat + 1] <= time) beat++;
    const preferred = reading[beat];
    let pitch = nearest;
    // Use a confident beat reading to resolve periods an octave or a fifth away. Keep the measured rhythm and register.
    if (pitch !== null && preferred?.pc != null && preferred.confidence >= BASS_LINE_CONFIDENT) {
      const inRegister = preferred.pc + 12 * Math.round((pitch - preferred.pc) / 12);
      if (Math.abs(inRegister - pitch) === 5) pitch = inRegister;
    }
    if (pitch === null || pitch < 23 || pitch > 60) {
      pending = undefined;
      if (active && ++gap >= 2) finish(index + 1 - gap);
      continue;
    }
    gap = 0;
    if (active?.pitch === pitch) {
      pending = undefined;
      if (index - active.start >= 5 && level > levels[index - 1] * 1.9 && level > levels[index - 2] * 1.9) {
        finish(index);
        active = { pitch, start: index, peak: level };
      } else {
        active.peak = Math.max(active.peak, level);
      }
      continue;
    }
    if (pending?.pitch !== pitch) pending = { pitch, start: index, peak: level };
    pending.peak = Math.max(pending.peak, level);
    if (index - pending.start + 1 >= BASS_MIN_FRAMES) {
      finish(pending.start);
      active = pending;
      pending = undefined;
    }
  }
  finish(levels.length - gap);
  return notes;
}

/** One kick on the beat; the built version adds only a few hits where the song's sections call for them. */
export function foundationDrumNotes(request: BandRequest, seedKicks?: readonly DrumOnset[]): NoteEvent[] {
  const { grid, plans, settings } = request;
  const notes: NoteEvent[] = [];
  const emit = (time: number, pitch: number, velocity: number) => {
    notes.push({ time, pitch, velocity: clampVelocity(velocity), duration: DRUM_DURATION });
  };
  let seedIndex = 0;
  for (const [index, time] of grid.beats.entries()) {
    const plan = plans[planIndexAt(plans, time)];
    if (!plan?.play.drums) continue;
    const pattern = plan.drumPattern ?? settings.drumPattern;
    const detected = pattern === "auto" && seedKicks !== undefined;
    if (pattern !== "beat" && pattern !== "build" && !detected) continue;
    const insideBar = beatInBar(grid, index);
    const downbeat = insideBar === 0;
    const duration = beatSpan(grid.beats, index);
    if (detected) {
      const reach = Math.min(0.075, duration * 0.24);
      while (seedIndex < seedKicks.length && seedKicks[seedIndex].time < time - reach) seedIndex++;
      if (!(seedKicks[seedIndex]?.time <= time + reach)) continue;
    }
    const kickTime = detected ? seedKicks[seedIndex++].time : time;
    emit(kickTime, KICK, (downbeat ? 88 : 76) + (plan.loud - 3) * 5);
    if (pattern === "beat" || /intro|outro/i.test(plan.name)) continue;
    const meter = barBeats(grid);
    const chorus = isChorusName(plan.name);
    const bridge = /bridge|break/i.test(plan.name);
    const backbeat = meter === 6 ? insideBar === 3 : meter === 3 ? insideBar === 2 : insideBar % 2 === 1;
    if (backbeat && (!bridge || insideBar === meter - 1)) emit(time, SIDE_STICK, chorus ? 78 : 61);
    const offbeat = time + duration * 0.5;
    if (offbeat < plan.end && (chorus || (!bridge && insideBar === meter - 1))) emit(offbeat, CLOSED_HAT, chorus ? 58 : 46);
  }
  return notes;
}

/** A pedal octave copy mirrors nearly every readable guitar attack, pitch and duration. */
export function doublesGuitarOctave(bass: readonly NoteEvent[], guitar: readonly NoteEvent[]): boolean {
  if (bass.length < 12 || guitar.length < 12) return false;
  let matched = 0;
  let candidate = 0;
  for (const note of bass) {
    while (candidate < guitar.length && guitar[candidate].time < note.time - 0.065) candidate++;
    for (let index = candidate; index < guitar.length && guitar[index].time <= note.time + 0.065; index++) {
      const upper = guitar[index];
      if (upper.pitch - note.pitch === 12 && Math.min(note.duration, upper.duration) >= Math.max(note.duration, upper.duration) * 0.65) {
        matched++;
        candidate = index + 1;
        break;
      }
    }
  }
  return matched >= Math.max(bass.length, guitar.length) * 0.8;
}

/** Auto keeps the measured pitch class but chooses a stable octave when the stem's detected register is ambiguous. */
export function placeRecordedBass(notes: readonly NoteEvent[], range: { low: number; high: number }): NoteEvent[] {
  const register = notes.map(({ pitch }) => pitch).sort((a, b) => a - b);
  const home = Math.max(range.low, Math.min(range.high, register[Math.floor(register.length / 2)] ?? range.low));
  return notes.map((note) => {
    const nearest = note.pitch + 12 * Math.round((home - note.pitch) / 12);
    const pitch = nearest < range.low ? nearest + 12 : nearest > range.high ? nearest - 12 : nearest;
    return { ...note, pitch };
  });
}

export type Span = { start: number; end: number };

export function inside(time: number, spans: readonly Span[]): boolean {
  return spans.some(({ start, end }) => time >= start && time < end);
}

/**
 * The spans of the song, in seconds, where recorded notes of `kind` may take the place of the arranger's: automatic bars only. Manual
 * fills, bass notes, section locks, vamps and live endings stay on the arranger's path. Adjoining bars make one span.
 */
export function recordedSpans(request: BandRequest, kind: "drums" | "bass", accepts: (pattern: DrumPattern) => boolean = () => true): Span[] {
  const { grid, plans, settings } = request;
  const endTime = Math.min(request.trimEnd ?? Infinity, request.lengthFrames / RENDER_RATE);
  const marked = marksByBar(grid, settings.marks).byBar;
  const ending = settings.ending.kind === "hit" ? -1 : endingBar(grid, plans, settings.ending, request.trimEnd);
  const bars = barSpans(grid);
  const spans: Span[] = [];
  for (const [index, bar] of bars.entries()) {
    const plan = plans[planOfBar(plans, grid.beats, bar)] ?? plans[planIndexAt(plans, grid.beats[bar.start])];
    if (!plan?.play[kind] || plan.vamp || plan.locked || index === ending) continue;
    const override = settings.sections[plan.sectionId ?? WHOLE_SONG_ID];
    const start = index === 0 ? 0 : grid.beats[bar.start];
    const end = Math.min(endTime, index === bars.length - 1 ? endTime : barEnd(grid.beats, bar.start, bar.beats));
    if (start >= end) continue;
    if (kind === "drums") {
      if (!accepts(plan.drumPattern ?? settings.drumPattern) || override?.shape || override?.kick || override?.snare ||
          override?.cymbal || override?.hatOpen !== undefined || override?.percussion ||
          (override?.fill !== undefined && plans[planOfBar(plans, grid.beats, bars[index + 1] ?? bar)] !== plan) ||
          marked.get(index)?.some(({ kind }) => kind !== "bass-out")) continue;
    } else {
      if (plan.styleBass || plan.bassPart === "rest" || override?.octave || override?.bassArticulation || override?.bassKick ||
          marked.get(index)?.some(({ kind }) => kind === "bass-out" || kind === "stop" || kind === "hit") ||
          settings.bassOverrides.some((note) => note.start < end && note.end > start)) continue;
    }
    const previous = spans.at(-1);
    if (previous?.end === start) previous.end = end;
    else spans.push({ start, end });
  }
  return spans;
}

/** Replace only automatic bars. Keep manual fills, bass notes, section locks and live endings on the arranger's path. */
export function useRecordedParts(
  request: BandRequest,
  kind: "drums" | "bass",
  proposed: NoteEvent[],
  recorded: readonly NoteEvent[],
  accepts: (pattern: DrumPattern) => boolean = () => true,
): NoteEvent[] {
  if (!recorded.length) return proposed;
  const spans = recordedSpans(request, kind, accepts);
  if (!spans.length) return proposed;
  const replacement = recorded.flatMap((note) => {
    if (kind === "drums") return inside(note.time, spans) ? [note] : [];
    return spans.flatMap(({ start, end }) => {
      const time = Math.max(note.time, start);
      const duration = Math.min(note.time + note.duration, end) - time;
      return duration > 0 ? [{ ...note, time, duration }] : [];
    });
  });
  const kept = proposed.filter(({ time }) => !inside(time, spans)).map((note) => {
    if (kind === "drums") return note;
    const next = spans.find(({ start }) => start > note.time && start < note.time + note.duration);
    return next ? { ...note, duration: next.start - note.time } : note;
  });
  return [...kept, ...replacement].sort((a, b) => a.time - b.time);
}
