// Phrases that run against their line: English and numbers in a Persian line, Persian in an English one.
// On the screen such a phrase starts where the rest of the line ends, so a selection that holds only a part of it
// together with text outside it falls into two pieces, and drops the letters the mouse has just passed over.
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

/** Where a selection from `pos` to `other` in the same line ends at `pos`: a phrase it leaves is taken whole. */
export function wholePhraseEnd(line: BidiLine, pos: number, other: number): number {
  const left = phrasesAround(line, pos).find(([from, to]) => other < from || other > to);
  if (!left) return pos;
  return pos < other ? left[0] : left[1];
}

/** The same for a selection that goes on in another line, unless the phrase is the last thing on its way out. */
export function wholePhraseOut(line: BidiLine, pos: number, way: 'forward' | 'back'): number {
  const left = phrasesAround(line, pos)
    .find(([from, to]) => LETTER_OR_DIGIT.test(way === 'forward' ? line.text.slice(to) : line.text.slice(0, from)));
  if (!left) return pos;
  return way === 'forward' ? left[0] : left[1];
}
