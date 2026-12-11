// Forced alignment of known lyrics (spec 185). An acoustic model gives, for every 20 ms frame of the vocals, how likely each letter is
// (CTC emissions). Given the words of a line, the best path through those emissions says when each letter, and so each word, is sung.
// Unlike transcription, the model never has to recognise the words, only place them, so a held or unclear sung word still lands.
// Pure: the model call is elsewhere (lyrics-align-worker.ts), and these functions are tested on hand-made emissions.

/** The acoustic model: wav2vec2-base-960h (Facebook, Apache-2.0), English letters. ONNX export for transformers.js, pinned by commit. */
export const ALIGNER_REPO = "Xenova/wav2vec2-base-960h";
export const ALIGNER_REVISION = "a19f851b3d42865797e410752b4c570c871e4825";
export const ALIGNER_LICENCE = "Apache-2.0";
/** Seconds per emission frame: the model's 320-sample stride at 16 kHz. */
export const FRAME_SECONDS = 0.02;
/** The blank token (`<pad>`) and the word separator (`|`) of the model's vocabulary. */
export const BLANK = 0;
export const WORD_SEPARATOR = "|";

/** A line's tokens, and for each token the word it belongs to (-1 for a separator). */
export interface LineTokens {
  ids: number[];
  word: number[];
  words: string[];
}

/**
 * The tokens of a line for a letter vocabulary such as `{ "|": 4, "E": 5, "'": 27 }`: each word's letters in upper case, words joined by
 * the separator. Characters the vocabulary lacks (digits, accents it has no letter for, punctuation) are left out; a word with none left
 * is dropped.
 */
export function lineTokens(text: string, vocab: Readonly<Record<string, number>>): LineTokens {
  const ids: number[] = [];
  const word: number[] = [];
  const words: string[] = [];
  for (const raw of text.split(/\s+/)) {
    const letters = [...raw.normalize("NFKD").replace(/\p{M}/gu, "").replace(/[’‘]/g, "'").toUpperCase()].filter(
      (char) => char !== WORD_SEPARATOR && vocab[char] !== undefined,
    );
    // An apostrophe alone, or at an edge (quotes), is not sung.
    while (letters[0] === "'") letters.shift();
    while (letters.at(-1) === "'") letters.pop();
    if (!letters.length) continue;
    if (ids.length && vocab[WORD_SEPARATOR] !== undefined) {
      ids.push(vocab[WORD_SEPARATOR]);
      word.push(-1);
    }
    for (const char of letters) {
      ids.push(vocab[char]);
      word.push(words.length);
    }
    words.push(raw);
  }
  return { ids, word, words };
}

/** Turns raw scores (frames × vocabulary, row by row) into log-probabilities, row by row, in place. */
export function logSoftmax(scores: Float32Array, vocabulary: number): Float32Array {
  for (let row = 0; row < scores.length; row += vocabulary) {
    let max = -Infinity;
    for (let k = 0; k < vocabulary; k++) max = Math.max(max, scores[row + k]);
    let sum = 0;
    for (let k = 0; k < vocabulary; k++) sum += Math.exp(scores[row + k] - max);
    const log = max + Math.log(sum);
    for (let k = 0; k < vocabulary; k++) scores[row + k] -= log;
  }
  return scores;
}

/** Where the line was found: the frame each token starts and ends on, and how well the letters fit. */
export interface TokenPath {
  /** First and last frame of each token, lined up with `LineTokens.ids`. */
  start: number[];
  end: number[];
  /** Mean log-probability of each token's best frame. Near 0 is a clear fit; very negative means the letters were not heard. */
  score: number;
}

/**
 * The best CTC path of `tokens` through `logProbs` (frames × vocabulary). The path may start and end on any frame: what comes before
 * and after the line (other lines, breaths, the band) is left out of it. Inside the line, blanks may come between any two tokens and
 * must come between two equal tokens. Null when there are fewer frames than the line needs.
 */
export function forcedAlign(logProbs: Float32Array, vocabulary: number, tokens: readonly number[]): TokenPath | null {
  const frames = Math.floor(logProbs.length / vocabulary);
  const length = tokens.length;
  if (!length) return null;
  // States: blank, token 0, blank, token 1, … token L−1, blank.
  const states = 2 * length + 1;
  const tokenOf = (s: number) => (s % 2 === 0 ? BLANK : tokens[(s - 1) >> 1]);
  let needed = length;
  for (let i = 1; i < length; i++) if (tokens[i] === tokens[i - 1]) needed++;
  if (frames < needed) return null;
  const score = new Float64Array(frames * states).fill(-Infinity);
  const from = new Int32Array(frames * states).fill(-2);
  for (let t = 0; t < frames; t++) {
    const row = t * vocabulary;
    for (let s = 0; s < states; s++) {
      // The line may begin here, on its first token (a leading blank would only add cost before the line).
      let best = s === 1 ? 0 : -Infinity;
      let back = s === 1 ? -1 : -2;
      if (t > 0) {
        const previous = (t - 1) * states;
        if (score[previous + s] > best) {
          best = score[previous + s];
          back = s;
        }
        if (s > 0 && score[previous + s - 1] > best) {
          best = score[previous + s - 1];
          back = s - 1;
        }
        if (s > 1 && s % 2 === 1 && tokenOf(s) !== tokenOf(s - 2) && score[previous + s - 2] > best) {
          best = score[previous + s - 2];
          back = s - 2;
        }
      }
      if (best === -Infinity) continue;
      score[t * states + s] = best + logProbs[row + tokenOf(s)];
      from[t * states + s] = back;
    }
  }
  // The line ends on its last token: the best frame to end on.
  const last = states - 2;
  let endFrame = -1;
  let bestEnd = -Infinity;
  for (let t = 0; t < frames; t++) {
    if (score[t * states + last] > bestEnd) {
      bestEnd = score[t * states + last];
      endFrame = t;
    }
  }
  if (endFrame < 0) return null;
  const start = new Array<number>(length).fill(-1);
  const end = new Array<number>(length).fill(-1);
  const peak = new Array<number>(length).fill(-Infinity);
  let s = last;
  for (let t = endFrame; t >= 0 && s >= 0; t--) {
    if (s % 2 === 1) {
      const token = (s - 1) >> 1;
      if (end[token] < 0) end[token] = t;
      start[token] = t;
      peak[token] = Math.max(peak[token], logProbs[t * vocabulary + tokens[token]]);
    }
    s = from[t * states + s];
  }
  if (start.some((frame) => frame < 0)) return null;
  return { start, end, score: peak.reduce((sum, value) => sum + value, 0) / length };
}

/** A word placed by the aligner, in seconds from the start of the audio the emissions came from. */
export interface AlignedWord {
  text: string;
  start: number;
  end: number;
}

/** The words of a line from its token path. */
export function wordsOfPath(line: LineTokens, path: TokenPath): AlignedWord[] {
  return line.words.map((text, index) => {
    const tokens = line.word.flatMap((word, k) => (word === index ? [k] : []));
    return {
      text,
      start: path.start[tokens[0]] * FRAME_SECONDS,
      end: (path.end[tokens[tokens.length - 1]] + 1) * FRAME_SECONDS,
    };
  });
}

/**
 * A line's path is trusted when its letters' mean log-probability is at least this. Below it the letters were mostly not heard (the line
 * was not sung there, or the vocals are buried), and the line keeps the time the transcript gave it.
 */
export const MIN_LINE_SCORE = -3;

/** Seconds of vocals before a line's transcript time, and after the next line's, that its piece includes. */
export const LINE_LEAD_SECONDS = 2;
export const LINE_TAIL_SECONDS = 1;
/** The longest piece the aligner reads for one line. */
export const MAX_PIECE_SECONDS = 25;

/** A line as the transcript timed it (from `alignLyrics`). */
export interface TranscriptLine {
  time: number;
  text: string;
  estimated: boolean;
}

/**
 * Where a line's time came from: the aligner, the transcript's heard words, or placed between its neighbours. "not-sung" is a placed
 * line that the recording seems to leave out (spec 185): nothing at all was heard between its neighbours.
 */
export type LineTiming = "aligned" | "heard" | "estimated" | "not-sung";

/** The piece of vocals, in song seconds, the aligner reads for each sung line (by its index in `lines`). Breaks ("") get none. */
export function linePieces(lines: readonly TranscriptLine[], duration: number): { line: number; start: number; end: number }[] {
  const sung = lines.flatMap((line, index) => (line.text ? [index] : []));
  return sung.map((index, k) => {
    const line = lines[index];
    const previous = k > 0 ? lines[sung[k - 1]].time : 0;
    const next = k + 1 < sung.length ? lines[sung[k + 1]].time : duration;
    // A line the transcript did not hear may be anywhere between its neighbours.
    const start = Math.max(0, line.estimated ? previous : Math.min(line.time - LINE_LEAD_SECONDS, line.time));
    const end = Math.min(duration, Math.max(next, line.time) + LINE_TAIL_SECONDS, start + MAX_PIECE_SECONDS);
    return { line: index, start, end };
  });
}

/**
 * The lines with the aligner's times where it placed a line well (score at least MIN_LINE_SCORE) and in order: an aligned time before the
 * line before it is not used. Other lines keep the transcript's time. A break takes the time of the line after it.
 */
export function applyLineAlignment(
  lines: readonly TranscriptLine[],
  pieces: readonly { line: number; start: number }[],
  results: readonly ({ words: AlignedWord[]; score: number } | null)[],
): (TranscriptLine & { timing: LineTiming })[] {
  const found = new Map<number, number>();
  pieces.forEach((piece, k) => {
    const result = results[k];
    if (result && result.words.length && result.score >= MIN_LINE_SCORE) found.set(piece.line, piece.start + result.words[0].start);
  });
  const out = lines.map((line) => ({ ...line, timing: (line.estimated ? "estimated" : "heard") as LineTiming }));
  let previous = 0;
  out.forEach((line, index) => {
    if (!line.text) return;
    const time = found.get(index);
    if (time !== undefined && time >= previous) {
      line.time = Math.round(time * 100) / 100;
      line.estimated = false;
      line.timing = "aligned";
    }
    previous = Math.max(previous, line.time);
  });
  for (let index = out.length - 2; index >= 0; index--) if (!out[index].text) out[index].time = out[index + 1].time;
  return out;
}
