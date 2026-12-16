// Listening reviews for the analysis scoreboard (spec 237). A truth file names the exact take it was checked against (the source
// track's SHA-256 and the song's length, both read from the library index), so a different recording is never scored as if it
// were the same one. Short excerpts are reviewed by ear, blind to what the app found, and kept apart from `confirmedBy`: a review
// says what one person heard in one stretch of the song, and never turns a draft field into a confirmed one by itself.

/** The take a truth file was checked against. */
export interface Take {
  /** The song's length in seconds, as the library has it. */
  duration: number;
  /** SHA-256 of the source track's file, lowercase hex. */
  sha256?: string;
}

export const REVIEW_FIELDS = ["key", "tempo", "beats", "sections", "chords", "lyrics"] as const;
export type ReviewField = (typeof REVIEW_FIELDS)[number];

/** One listening check of one field over one stretch of the song. */
export interface Review {
  field: ReviewField;
  /** Start and end of the excerpt, in seconds. */
  from: number;
  to: number;
  performer: string;
  /** What the listener found against the truth file's value: it agrees, it differs, or they could not tell. */
  verdict: "agrees" | "differs" | "unsure";
  /** How sure, in the listener's words, e.g. "could be Bm7". */
  uncertainty?: string;
  /** ISO date of the review. */
  date: string;
  /** A review left part-way stays a draft and is never counted. */
  status: "done" | "draft";
}

/** How long a take may differ in length and still be the same file. */
const SAME_LENGTH_S = 0.5;

/** Checks a truth file's `take` entry. Throws with the file's name and the problem. */
export function parseTake(value: unknown, file: string): Take {
  const take = value as Partial<Take> | null;
  if (typeof take !== "object" || take === null || !Number.isFinite(take.duration) || take.duration! <= 0)
    throw new Error(`${file}: the take needs its length in seconds`);
  if (take.sha256 !== undefined && !/^[0-9a-f]{64}$/.test(take.sha256)) throw new Error(`${file}: the take's sha256 is not 64 lowercase hex digits`);
  const unknown = Object.keys(take).filter((key) => key !== "duration" && key !== "sha256");
  if (unknown.length) throw new Error(`${file}: unknown take field ${unknown.join(", ")}`);
  return take as Take;
}

/** Checks a truth file's `reviews` list. Throws with the file's name and the problem. */
export function parseReviews(value: unknown, file: string): Review[] {
  if (!Array.isArray(value)) throw new Error(`${file}: reviews must be a list`);
  return value.map((entry, index) => {
    const review = entry as Partial<Review>;
    const where = `${file}: review ${index + 1}`;
    if (!REVIEW_FIELDS.includes(review.field as ReviewField)) throw new Error(`${where} names no field the scoreboard has`);
    if (!Number.isFinite(review.from) || !Number.isFinite(review.to) || review.from! < 0 || review.to! <= review.from!)
      throw new Error(`${where} needs a start before its end`);
    if (typeof review.performer !== "string" || !review.performer.trim()) throw new Error(`${where} needs who listened`);
    if (!["agrees", "differs", "unsure"].includes(review.verdict as string)) throw new Error(`${where}: the verdict is agrees, differs or unsure`);
    if (typeof review.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(review.date)) throw new Error(`${where} needs a date like 2026-12-16`);
    if (review.status !== "done" && review.status !== "draft") throw new Error(`${where}: the status is done or draft`);
    if (review.uncertainty !== undefined && typeof review.uncertainty !== "string") throw new Error(`${where}: uncertainty is text`);
    return review as Review;
  });
}

/** What the library holds for a song: its length and the source track's digest. */
export function takeOf(song: { duration: number; audio?: readonly { sha256?: string; kind?: string }[] }): Take {
  const source = song.audio?.find((track) => track.kind === "source") ?? song.audio?.[0];
  return source?.sha256 ? { duration: song.duration, sha256: source.sha256 } : { duration: song.duration };
}

/**
 * "same" when the library's take matches the one the truth was checked against, "different" when it does not, and "not recorded"
 * when the truth file names no take. A digest on both sides decides; otherwise the length does.
 */
export function compareTake(expected: Take | undefined, actual: Take): "same" | "different" | "not recorded" {
  if (!expected) return "not recorded";
  if (Math.abs(expected.duration - actual.duration) > SAME_LENGTH_S) return "different";
  if (expected.sha256 && actual.sha256) return expected.sha256 === actual.sha256 ? "same" : "different";
  return "same";
}

/** Joins excerpts that overlap, so one stretch reviewed twice counts as one sample. */
function distinctStretches(reviews: readonly Review[]): Review[] {
  const sorted = [...reviews].sort((a, b) => a.from - b.from);
  const out: Review[] = [];
  for (const review of sorted) {
    const last = out.at(-1);
    if (last && review.from < last.to) last.to = Math.max(last.to, review.to);
    else out.push({ ...review });
  }
  return out;
}

export interface ReviewTally {
  field: ReviewField;
  /** Distinct stretches where every finished review agreed. */
  agrees: number;
  /** Distinct stretches where any finished review heard a difference. */
  differs: number;
  /** Distinct stretches where the listener could not tell. */
  unsure: number;
  /** Seconds covered by finished reviews. */
  seconds: number;
}

/**
 * Finished reviews per field. Drafts are left out. Overlapping excerpts are one sample, and the stretch counts as "differs" when any
 * review of it heard a difference, "unsure" when none did but someone could not tell.
 */
export function tallyReviews(reviews: readonly Review[]): ReviewTally[] {
  const done = reviews.filter((review) => review.status === "done");
  return REVIEW_FIELDS.flatMap((field) => {
    const mine = done.filter((review) => review.field === field);
    if (!mine.length) return [];
    const tally: ReviewTally = { field, agrees: 0, differs: 0, unsure: 0, seconds: 0 };
    for (const stretch of distinctStretches(mine)) {
      const inside = mine.filter((review) => review.from < stretch.to && review.to > stretch.from);
      if (inside.some((review) => review.verdict === "differs")) tally.differs++;
      else if (inside.some((review) => review.verdict === "unsure")) tally.unsure++;
      else tally.agrees++;
      tally.seconds += stretch.to - stretch.from;
    }
    tally.seconds = Math.round(tally.seconds * 10) / 10;
    return [tally];
  });
}

/** One line for the scoreboard, such as "chords 3 agree, 1 differs (40 s)". */
export function tallyLine(tallies: readonly ReviewTally[]): string {
  if (!tallies.length) return "none";
  return tallies
    .map((t) => {
      const parts = [t.agrees && `${t.agrees} agree`, t.differs && `${t.differs} differ`, t.unsure && `${t.unsure} unsure`].filter(Boolean);
      return `${t.field} ${parts.join(", ")} (${Math.round(t.seconds)} s)`;
    })
    .join("; ");
}

/** An excerpt to listen to, with nothing from the app's analysis in it. */
export interface Excerpt {
  field: ReviewField;
  from: number;
  to: number;
  /** What to listen for, in words. */
  ask: string;
}

const EXCERPT_S = 8;
const ASKS: Record<"chords" | "sections" | "beats", string> = {
  chords: "Write the chords you hear, in order.",
  sections: "Say where the new part starts, to the nearest beat.",
  beats: "Tap along and say where the first beat of each bar falls.",
};

/**
 * Up to `count` excerpts per field for the fields not yet confirmed: one at each truth section start (or every 30 seconds without
 * sections), skipping stretches a finished review already covers. The excerpts carry no answer, so the listening stays blind.
 */
export function listeningQueue(
  truth: { duration?: number; sections?: { value: { start: number }[]; confirmedBy: string }; chords?: { confirmedBy: string }; beats?: { confirmedBy: string } },
  reviews: readonly Review[],
  take: Take,
  count = 3,
): Excerpt[] {
  const end = truth.duration ?? take.duration;
  const starts = truth.sections?.value.length ? truth.sections.value.map((section) => section.start) : Array.from({ length: Math.floor(end / 30) }, (_, i) => i * 30);
  const out: Excerpt[] = [];
  for (const field of ["chords", "sections", "beats"] as const) {
    const entry = truth[field];
    if (!entry || entry.confirmedBy === "Eduard") continue;
    const done = reviews.filter((review) => review.status === "done" && review.field === field);
    let added = 0;
    for (const start of starts) {
      if (added >= count) break;
      const from = Math.max(0, Math.round((field === "sections" ? start - EXCERPT_S / 2 : start) * 10) / 10);
      const to = Math.min(end, Math.round((from + EXCERPT_S) * 10) / 10);
      if (to - from < 2 || done.some((review) => review.from < to && review.to > from)) continue;
      out.push({ field, from, to, ask: ASKS[field] });
      added++;
    }
  }
  return out;
}

/** What the app saved inside an excerpt, shown only after the listener has written their answer. */
export function reveal(excerpt: Excerpt, reading: { chords?: { time: number; name: string }[]; sections?: number[]; beats?: number[]; downbeats?: number[] }): string {
  const within = (time: number) => time >= excerpt.from && time < excerpt.to;
  if (excerpt.field === "chords") {
    const before = reading.chords?.filter((chord) => chord.time < excerpt.from).at(-1);
    const names = [...(before ? [before] : []), ...(reading.chords ?? []).filter((chord) => within(chord.time))].map((chord) => chord.name);
    return names.length ? names.join(" ") : "no chords saved here";
  }
  const times = (excerpt.field === "sections" ? reading.sections : reading.downbeats) ?? [];
  const hits = times.filter(within).map((time) => `${Math.floor(time / 60)}:${(time % 60).toFixed(1).padStart(4, "0")}`);
  return hits.length ? hits.join(", ") : excerpt.field === "sections" ? "no section starts here" : "no downbeats saved here";
}
