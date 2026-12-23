// Plain strings that keep their order wherever they are drawn (messages, diagrams, paths): invisible marks go
// inside the string itself. For display only: never save, copy or name a file with the result.
import { ltrRanges } from './ltr-phrases.js';
import { dirOfText } from './text-direction.js';
import type { TextDir } from './text-direction.js';

export const LRI = '\u2066', PDI = '\u2069';
const RLI = '\u2067', RLM = '\u200f';
/** what opens a piece of each direction. RLM too: right after a bare RLI, Chromium draws a Persian digit in the wrong place («۱۸ - ۳۰» read «۱۳۰ - ۸») */
export const START: Readonly<Record<TextDir, string>> = { rtl: RLI + RLM, ltr: LRI };

function markPhrases(text: string): string {
  let out = '';
  let at = 0;
  for (const [from, to] of ltrRanges(text, { inRtl: true })) {
    out += text.slice(at, from) + LRI + text.slice(from, to) + PDI;
    at = to;
  }
  return out + text.slice(at);
}

/** `text` as it should be drawn inside a line of direction `around`. */
export function markedText(text: string, around: TextDir): string {
  const own = dirOfText(text);
  if (!own) return text;
  if (around === 'rtl') return markPhrases(text);
  return own === 'rtl' ? START.rtl + markPhrases(text) + PDI : text;
}

/** A file or folder name inside an element that has the name's own direction (`dirOfText(name)`). */
export const markedName = (name: string): string => markedText(name, dirOfText(name) ?? 'ltr');

/** A path whose folders stay in order, Persian names included. */
export const markedPath = (path: string): string => path.split(/([\\/]+)/).map((part) => markedText(part, 'ltr')).join('');
