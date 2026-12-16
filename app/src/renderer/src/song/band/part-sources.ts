// Where each bar of the generated drums and bass came from (spec 249), read from the final choices of a Generate: the recorded take, a
// pattern learned from it, the style, a section the performer locked, or a rest. Saved with the notes, so the Band panel can say what Auto
// chose without the performer listening to every bar. Pure.

import type { BandRequest } from "./band-job";
import { inside, type Span } from "./recorded-parts";
import { barEnd, barSpans, planIndexAt, planOfBar } from "./timing";

/**
 * `take`: the notes of the recorded stem. `take-beat`: a simple beat on the take's kick. `take-pattern`: the drum pattern learned from the
 * take. `unclear`: the section asks for the take's pattern, but the take was too unclear to learn, so the style plays. `style`: the style's
 * own part. `kept`: a section the performer locked. `rest`: the part does not play there.
 */
export type PartSource = "take" | "take-beat" | "take-pattern" | "unclear" | "style" | "kept" | "rest";
export const PART_SOURCES: readonly PartSource[] = ["take", "take-beat", "take-pattern", "unclear", "style", "kept", "rest"];

export interface SourceSpan {
  start: number;
  end: number;
  source: PartSource;
}

export type PartSources = { drums?: SourceSpan[]; bass?: SourceSpan[] };

/** What the generation chose for one part, from band-job's final choices. */
export interface SourceChoices {
  /** Spans played by the recorded notes. */
  take: readonly Span[];
  /** Drums: spans played by the simple beat. */
  simple?: readonly Span[];
  /** Drums: the simple beat follows the take's kick. */
  basicFromTake?: boolean;
  /** Drums: the plans (by index) whose pattern is the take's, and of those the ones whose groove was learned. */
  original?: ReadonlySet<number>;
  learned?: ReadonlySet<number>;
}

/** The source of each bar of one part, with adjoining bars of the same source joined. Bars before the first downbeat are not counted. */
export function partSources(request: Pick<BandRequest, "grid" | "plans">, kind: "drums" | "bass", choices: SourceChoices): SourceSpan[] {
  const { grid, plans } = request;
  const spans: SourceSpan[] = [];
  for (const bar of barSpans(grid)) {
    const start = grid.beats[bar.start];
    const end = barEnd(grid.beats, bar.start, bar.beats);
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) continue;
    const middle = (start + end) / 2;
    const planIndex = planOfBar(plans, grid.beats, bar);
    const index = planIndex >= 0 ? planIndex : planIndexAt(plans, start);
    const plan = plans[index];
    let source: PartSource;
    if (!plan || !plan.play[kind]) source = "rest";
    else if (plan.locked) source = "kept";
    else if (inside(middle, choices.take)) source = "take";
    else if (kind === "drums" && choices.simple && inside(middle, choices.simple)) source = choices.basicFromTake ? "take-beat" : "style";
    else if (kind === "drums" && choices.original?.has(index)) source = choices.learned?.has(index) ? "take-pattern" : "unclear";
    else source = "style";
    const previous = spans.at(-1);
    if (previous && previous.source === source && Math.abs(previous.end - start) < 1e-6) previous.end = end;
    else spans.push({ start, end, source });
  }
  return spans;
}

/** The most spans of one part that are kept, so a damaged entry cannot grow without limit. */
const MAX_SPANS = 2000;

function parseSpans(value: unknown): SourceSpan[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const spans = value.slice(0, MAX_SPANS).filter(
    (span): span is SourceSpan =>
      typeof span === "object" && span !== null &&
      Number.isFinite((span as SourceSpan).start) && Number.isFinite((span as SourceSpan).end) &&
      (span as SourceSpan).start >= 0 && (span as SourceSpan).end > (span as SourceSpan).start &&
      PART_SOURCES.includes((span as SourceSpan).source),
  );
  return spans.length ? spans.map(({ start, end, source }) => ({ start, end, source })) : undefined;
}

/** Reads saved sources. Anything malformed is left out. */
export function parsePartSources(value: unknown): PartSources | undefined {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return undefined;
  const drums = parseSpans((value as PartSources).drums);
  const bass = parseSpans((value as PartSources).bass);
  return drums || bass ? { ...(drums ? { drums } : {}), ...(bass ? { bass } : {}) } : undefined;
}

/** How the Band panel names each source. */
export const SOURCE_LABELS: Record<PartSource, string> = {
  take: "played like the take",
  "take-beat": "simple beat on the take's kick",
  "take-pattern": "pattern from the take",
  unclear: "style (the take was unclear)",
  style: "style",
  kept: "kept by you",
  rest: "rest",
};

/**
 * The sources of a part inside one section, as the panel says them: each with the bars it covers, counted from 1 at the first downbeat.
 * Spans are cut to the section, and a span that only touches it is left out.
 */
export function sectionSources(
  spans: readonly SourceSpan[] | undefined,
  grid: Pick<BandRequest, "grid">["grid"],
  section: { start: number; end: number },
): { source: PartSource; label: string; bars: string }[] {
  if (!spans?.length) return [];
  const barTimes = barSpans(grid).map((bar) => grid.beats[bar.start]);
  const barAt = (time: number) => {
    let bar = 0;
    barTimes.forEach((start, index) => {
      if (start <= time + 1e-6) bar = index;
    });
    return bar + 1;
  };
  return spans
    .filter((span) => span.end > section.start + 1e-6 && span.start < section.end - 1e-6)
    .map((span) => {
      const first = barAt(Math.max(span.start, section.start));
      const last = barAt(Math.min(span.end, section.end) - 1e-3);
      return { source: span.source, label: SOURCE_LABELS[span.source], bars: first === last ? `bar ${first}` : `bars ${first} to ${last}` };
    });
}
