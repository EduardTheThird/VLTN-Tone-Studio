// How a recording differs from the pasted lyrics (spec 185, item 3). The pasted words are the official lyrics, and the recording is a
// take of them: it can skip a line, sing one again, or add words that were never written down. The chart always keeps the pasted words;
// this only says which lines the take seems to leave out, and where it sings words that are not in them. Pure, so it is tested without
// the model.

import { alignWords, normaliseWord, type TimedWord } from "./lyrics-align";

/** Words the recording sings that match no pasted word. */
export interface ExtraSinging {
  start: number;
  end: number;
  /** The words as the transcriber heard them. */
  words: string;
  /** The pasted line these words sing again, when they match one well enough. */
  repeats?: string;
}

export interface TakeReport {
  /** Indexes in the pasted lines of the lines the recording seems not to sing. */
  notSung: number[];
  extra: ExtraSinging[];
}

/** A run of unmatched heard words this long or longer is reported. Shorter runs are ad-libs or misheard words. */
export const EXTRA_MIN_WORDS = 4;
/** A pause longer than this between two unmatched heard words starts a new run. */
export const EXTRA_PAUSE_SECONDS = 2;
/** Share of a pasted line's words that must be found in a run for the run to count as that line sung again. */
export const REPEAT_MIN_SHARE = 0.6;
/** Pasted lines shorter than this are not used to name a repeat: two or three words match too much by chance. */
const REPEAT_MIN_WORDS = 3;

function wordsOf(line: string): string[] {
  return line
    .split(/\s+/)
    .map(normaliseWord)
    .filter(Boolean);
}

/**
 * Compares the pasted `lines` ("" for a break) with the words the transcriber heard.
 *
 * A line counts as heard when at least half of its words were matched. A line that was not heard is one the take leaves out when the
 * transcriber heard almost nothing between the heard lines around it, apart from another line sung again: fewer words than half the
 * line's. Otherwise the words there are taken to be that line, misheard. Nothing is marked when fewer than half of the sung lines were
 * heard, since then the transcript, not the take, is the problem.
 *
 * Runs of at least EXTRA_MIN_WORDS heard words that match no heard line are reported as extra singing, unless they sit where a line
 * that was not heard belongs (then they are most likely that line, misheard). A run that mostly sings a pasted line names it.
 */
export function takeReport(lines: readonly string[], heard: readonly TimedWord[]): TakeReport {
  const sung: { line: number; norm: string }[] = [];
  lines.forEach((line, index) => {
    for (const norm of wordsOf(line)) sung.push({ line: index, norm });
  });
  const hearing = heard.map((word) => ({ ...word, norm: normaliseWord(word.text) })).filter((word) => word.norm);
  const matches = alignWords(
    sung.map((word) => word.norm),
    hearing.map((word) => word.norm),
  );
  const counts = lines.map((line) => wordsOf(line).length);
  const found = lines.map(() => 0);
  sung.forEach((word, k) => {
    if (matches[k] !== null) found[word.line]++;
  });
  const isHeard = (index: number) => found[index] > 0 && found[index] * 2 >= counts[index];
  // For each heard line, the first and last heard word its words matched. Only those words are spoken for.
  const spans = lines.map(() => ({ first: Infinity, last: -Infinity }));
  const used = new Set<number>();
  sung.forEach((word, k) => {
    const h = matches[k];
    if (h === null || !isHeard(word.line)) return;
    used.add(h);
    spans[word.line].first = Math.min(spans[word.line].first, h);
    spans[word.line].last = Math.max(spans[word.line].last, h);
  });

  // Runs of words no heard line speaks for, split at long pauses.
  const runs: { from: number; to: number; repeats?: string }[] = [];
  let from = -1;
  const close = (to: number) => {
    if (from >= 0) {
      const repeats = to - from + 1 >= EXTRA_MIN_WORDS ? repeatedLine(lines, hearing.slice(from, to + 1).map((word) => word.norm)) : undefined;
      runs.push({ from, to, ...(repeats !== undefined ? { repeats } : {}) });
    }
    from = -1;
  };
  hearing.forEach((word, h) => {
    if (used.has(h)) return close(h - 1);
    if (from >= 0 && word.start - hearing[h - 1].end > EXTRA_PAUSE_SECONDS) close(h - 1);
    if (from < 0) from = h;
  });
  close(hearing.length - 1);

  // Where each line that was not heard belongs: the heard words between the heard lines around it.
  const sungLines = lines.flatMap((_, index) => (counts[index] ? [index] : []));
  const missing = sungLines.flatMap((index, k) => {
    if (isHeard(index)) return [];
    let before = -1;
    for (let j = k - 1; j >= 0 && before < 0; j--) if (isHeard(sungLines[j])) before = spans[sungLines[j]].last;
    let after = hearing.length;
    for (let j = k + 1; j < sungLines.length && after === hearing.length; j++) if (isHeard(sungLines[j])) after = spans[sungLines[j]].first;
    return [{ index, before, after }];
  });
  const inGap = (h: number, gap: { before: number; after: number }) => h > gap.before && h < gap.after;

  const notSung: number[] = [];
  if (sungLines.length && sungLines.filter(isHeard).length * 2 >= sungLines.length) {
    for (const gap of missing) {
      let other = 0;
      for (const run of runs) {
        if (run.repeats !== undefined) continue;
        for (let h = run.from; h <= run.to; h++) if (inGap(h, gap)) other++;
      }
      if (other * 2 < counts[gap.index]) notSung.push(gap.index);
    }
  }
  const skipped = new Set(notSung);
  const extra: ExtraSinging[] = runs
    .filter((run) => run.to - run.from + 1 >= EXTRA_MIN_WORDS)
    .filter((run) => run.repeats !== undefined || !missing.some((gap) => !skipped.has(gap.index) && (inGap(run.from, gap) || inGap(run.to, gap))))
    .map((run) => {
      const words = hearing.slice(run.from, run.to + 1);
      return {
        start: words[0].start,
        end: words[words.length - 1].end,
        words: words.map((word) => word.text.trim()).join(" "),
        ...(run.repeats !== undefined ? { repeats: run.repeats } : {}),
      };
    });
  return { notSung, extra };
}

/** The pasted line that `words` sing again, if one is mostly found in them. The best match wins. */
function repeatedLine(lines: readonly string[], words: readonly string[]): string | undefined {
  let best: { line: string; share: number } | undefined;
  for (const line of lines) {
    const own = wordsOf(line);
    if (own.length < REPEAT_MIN_WORDS) continue;
    const found = alignWords(own, words).filter((match) => match !== null).length;
    const share = found / own.length;
    if (share >= REPEAT_MIN_SHARE && (!best || share > best.share)) best = { line, share };
  }
  return best?.line;
}
