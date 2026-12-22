// Which parts of a Persian line keep their own left-to-right order: URLs, e-mails, paths and English text
// inside quotes or brackets. Pure text in, ranges out; the editor, the exports and the panels all use it.

export type TextRange = [from: number, to: number];

/** any Persian, Arabic or Hebrew letter: it makes its whole line right-to-left */
export const RTL_LETTER = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufeff]/;
/** stands in for inline code and other non-text content, so positions stay true */
export const HOLE = '\ufffc';

const ISLAND_RE = /<(?:https?:|mailto:)[^>\s]+>|(?:https?:\/\/|www\.)[^\s؀-ۿ«»"\ufffc]+|[\w.+-]+@[\w-]+(?:\.[\w-]+)+|[A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+)*\/(?=[\s؀-ۿ«»"),.:;!?]|$)|[A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+)+/g;
const ISLAND_TAIL = /[.,:;!?)»"']+$/;
const QUOTED_RE = /[«"“]([^«»"“”\n]{2,})[»"”]/g;
// a quote mark between two letters is an apostrophe (don't), not the end of the phrase
const SINGLE_QUOTED_RE = /(?<![\p{L}\p{N}])['‘]((?:[^'‘’\n]|(?<=\p{L})['’](?=\p{L})){2,})['’](?![\p{L}\p{N}])/gu;
const BRACKETED_RE = /\(([^()\n]{2,})\)|\[([^[\]\n]{2,})\]/g;
const MARKDOWN_LINK_RE = /!?\[[^\]\n]*\]\([^)\n]*\)/g;
const LATIN_LETTER = /\p{Script=Latin}/u;
const STARTS_LATIN = /^[\s([]*[A-Za-z0-9]/;

const isEnglish = (text: string): boolean => LATIN_LETTER.test(text) && !RTL_LETTER.test(text);

function islands(text: string): TextRange[] {
  const out: TextRange[] = [];
  for (const m of text.matchAll(ISLAND_RE)) {
    const found = m[0].startsWith('<') ? m[0] : m[0].replace(ISLAND_TAIL, '');
    if (found.length > 1) out.push([m.index, m.index + found.length]);
  }
  return out;
}

/** the inside of every pair the pattern finds, when `accept` takes it */
function insides(text: string, pattern: RegExp, accept: (inner: string) => boolean): TextRange[] {
  const out: TextRange[] = [];
  for (const m of text.matchAll(pattern)) {
    const inner = m[1] ?? m[2] ?? '';
    if (accept(inner)) out.push([m.index + 1, m.index + 1 + inner.length]);
  }
  return out;
}

/** a range inside or across a bigger one is dropped: the bigger one already keeps its order */
function outermost(ranges: TextRange[]): TextRange[] {
  const kept: TextRange[] = [];
  for (const r of ranges.sort((x, y) => (y[1] - y[0]) - (x[1] - x[0]))) {
    if (!kept.some(([from, to]) => r[0] < to && from < r[1])) kept.push(r);
  }
  return kept.sort((x, y) => x[0] - y[0]);
}

const phrases = (text: string): TextRange[] => [
  ...insides(text, QUOTED_RE, (inner) => isEnglish(inner) || (STARTS_LATIN.test(inner) && !RTL_LETTER.test(inner))),
  ...insides(text, SINGLE_QUOTED_RE, isEnglish),
  ...insides(text, BRACKETED_RE, isEnglish),
];

const hide = (text: string, pattern: RegExp): string => text.replace(pattern, (m) => HOLE.repeat(m.length));

/** The left-to-right parts of one line or block. `noIslands` is the same text with its links hidden too. */
export function ltrRanges(text: string, noIslands = text): TextRange[] {
  if (!RTL_LETTER.test(text)) return [];
  return outermost([...phrases(text), ...islands(noIslands)]);
}

/** The same for raw Markdown: code is skipped, and an English link stays in one piece, address included. */
export function ltrRangesInSource(line: string): TextRange[] {
  if (!RTL_LETTER.test(line)) return [];
  const text = hide(line, /`[^`]*`/g);
  const links = [...text.matchAll(MARKDOWN_LINK_RE)].filter((m) => isEnglish(m[0]))
    .map((m): TextRange => [m.index, m.index + m[0].length]);
  return outermost([...phrases(text), ...islands(text), ...links]);
}
