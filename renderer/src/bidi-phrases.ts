// Phrases that run against their line: English and numbers in a Persian line, Persian in an English one.
// On the screen such a phrase starts where the rest of the line ends, so letters that stand side by side there can be
// far apart in the text: a selection that follows the mouse into a phrase is made of more than one piece of the text.
import bidiFactory from 'bidi-js';
import type { TextRange } from './ltr-phrases.js';
import type { TextDir } from './text-direction.js';

export interface Isolate { range: TextRange; dir: TextDir }

/** the embedding level of every character: a phrase is a stretch that sits higher than what is around it */
export interface BidiLine { text: string; levels: readonly number[]; base: number }

const bidi = bidiFactory();
const OPEN: Readonly<Record<TextDir, string>> = { ltr: '\u2066', rtl: '\u2067' };
const CLOSE = '\u2069';
const LETTER_OR_DIGIT = /[\p{L}\p{N}]/u;

/** The levels a browser gives `text` in a line of direction `dir`. */
export function bidiLine(text: string, isolates: readonly Isolate[], dir: TextDir): BidiLine {
  const marks = isolates.flatMap(({ range: [from, to], dir: own }) => [
    { at: from, sign: OPEN[own], order: -to },
    { at: to, sign: CLOSE, order: -Infinity },
  ]).sort((a, b) => a.at - b.at || a.order - b.order);
  let marked = '', done = 0;
  const places: number[] = [];
  const copyTo = (end: number): void => {
    for (; done < end; done++) { places.push(marked.length); marked += text.charAt(done); }
  };
  for (const { at, sign } of marks) { copyTo(at); marked += sign; }
  copyTo(text.length);
  const { levels } = bidi.getEmbeddingLevels(marked, dir);
  const base = dir === 'rtl' ? 1 : 0;
  return { text, base, levels: places.map((place) => levels[place] ?? base) };
}

/** The phrases `pos` is inside of, the widest first. */
export function phrasesAround({ levels, base }: BidiLine, pos: number): TextRange[] {
  const found: TextRange[] = [];
  const level = (at: number): number => levels[at] ?? -1;
  const own = Math.min(level(pos - 1), level(pos));
  for (let around = base; own > around;) {
    let from = pos, to = pos;
    while (level(from - 1) > around) from--;
    while (level(to) > around) to++;
    const lowest = levels.slice(from, to).reduce((a, b) => Math.min(a, b), Infinity);
    if ((lowest - around) % 2) found.push([from, to]);
    around = lowest;
  }
  return found;
}

/** The phrases that start or end at `pos`. */
export function phrasesBeside(line: BidiLine, pos: number): TextRange[] {
  return [...phrasesAround(line, pos - 1), ...phrasesAround(line, pos + 1)].filter(([from, to]) => from === pos || to === pos);
}

/** What the mouse passed over in one line of text, when the selection goes past one or both of its ends. */
export type OpenEnd = 'none' | 'start' | 'end';

interface End {
  at: number;
  /** the pointer is outside this phrase, on its edge: none of its letters are cut off */
  beside?: TextRange | null;
}

/** the part of `phrase` that is in the same row on the screen as `pos` */
export type RowOf = (phrase: TextRange, pos: number) => TextRange;

const holds = ([from, to]: TextRange, [a, b]: TextRange): boolean => from <= a && b <= to;

/** the widest phrase that `end` is inside of and `other` is not */
const phraseLeft = (line: BidiLine, end: End, other: number): TextRange | undefined =>
  phrasesAround(line, end.at).find((phrase) => (other < phrase[0] || other > phrase[1]) && !(end.beside && holds(end.beside, phrase)));

function piecesBetween(line: BidiLine, from: End, to: End, rowOf: RowOf): TextRange[] {
  const start = phraseLeft(line, from, to.at);
  if (start) {
    const [first, last] = rowOf(start, from.at);
    return [...piecesBetween(line, { at: first }, from, rowOf), ...piecesBetween(line, { at: last, beside: start }, to, rowOf)];
  }
  const end = phraseLeft(line, to, from.at);
  if (end) {
    const [first, last] = rowOf(end, to.at);
    return [...piecesBetween(line, from, { at: first, beside: end }, rowOf), ...piecesBetween(line, to, { at: last }, rowOf)];
  }
  return [[from.at, to.at]];
}

function joined(pieces: readonly TextRange[]): TextRange[] {
  const out: TextRange[] = [];
  for (const [from, to] of [...pieces].sort((a, b) => a[0] - b[0] || a[1] - b[1])) {
    const last = out.at(-1);
    if (last && from <= last[1]) last[1] = Math.max(last[1], to);
    else out.push([from, to]);
  }
  return out;
}

/**
 * The letters between two places of a line as they stand on the screen, in the order of the text. An end inside a
 * phrase takes the letters on the side the selection came from, which are not the next ones in the text.
 */
export function piecesOf(line: BidiLine, from: End, to: End, rowOf: RowOf, open: OpenEnd = 'none'): TextRange[] {
  const size = line.text.length;
  const isWholeLine = ([a, b]: TextRange): boolean => !LETTER_OR_DIGIT.test(line.text.slice(0, a) + line.text.slice(b));
  if (open === 'none') return joined(piecesBetween(line, from, to, rowOf));
  const inside = open === 'end' ? from : to;
  const phrase = phraseLeft(line, inside, open === 'end' ? Infinity : -1);
  if (!phrase || isWholeLine(phrase)) return [[open === 'end' ? from.at : 0, open === 'end' ? size : to.at]];
  const [first, last] = rowOf(phrase, inside.at);
  return joined(open === 'end'
    ? [...piecesBetween(line, { at: first }, inside, rowOf), [last, size]]
    : [[0, first], ...piecesBetween(line, inside, { at: last }, rowOf)]);
}

/** Pieces of the first line, everything between, pieces of the last line: neighbours grow together. */
export const joinPieces = (pieces: readonly TextRange[]): TextRange[] => joined(pieces.filter(([from, to]) => from <= to)).filter(([from, to]) => from < to);

/** Where a row starts and ends: the furthest places of `phrase` for which `isSameRow` holds. */
export function rowWithin([from, to]: TextRange, pos: number, isSameRow: (at: number) => boolean): TextRange {
  let first = pos, last = pos;
  for (let low = from, high = pos; low <= high;) {
    const middle = Math.floor((low + high) / 2);
    if (isSameRow(middle)) { first = middle; high = middle - 1; } else low = middle + 1;
  }
  for (let low = pos, high = to - 1; low <= high;) {
    const middle = Math.floor((low + high) / 2);
    if (isSameRow(middle)) { last = middle + 1; low = middle + 1; } else high = middle - 1;
  }
  return [first, last];
}
