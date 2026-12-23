// Which parts of a Persian line keep their own left-to-right order: a whole English phrase with its brackets,
// quotes and signs, an address, a phone number, a date. Pure text in, ranges out.
// The browser already orders plain words well, so only a phrase that it would shuffle gets a range.
import { LATIN_LETTER, RTL_LETTER } from './text-direction.js';
import { pairsOf } from './text-pairs.js';
import type { TextPairs } from './text-pairs.js';

export type TextRange = [from: number, to: number];

/** stands in for inline code and other non-text content, so positions stay true */
export const HOLE = '\ufffc';

const ZWNJ = '\u200c';
const DIGIT = '[0-9۰-۹٠-٩]';
const URL_RE = /(?:https?:\/\/|www\.)[^\s«»"<>،؛؟\ufffc]+/g;
const URL_TAIL = /[.,:;!?'’”…]+$/;
/** full dates with dashes, phone numbers and card numbers: digits in groups that must not trade places */
const NUMBER_RE = new RegExp([
  `${DIGIT}{4}-${DIGIT}{1,2}-${DIGIT}{1,2}`,
  `${DIGIT}{1,2}-${DIGIT}{1,2}-${DIGIT}{4}`,
  `${DIGIT}{4}([ -])${DIGIT}{4}\\1${DIGIT}{4}\\1${DIGIT}{4}`,
  `(?:\\+${DIGIT}{1,3}|[0۰٠]${DIGIT}{1,4})(?:[ -]?${DIGIT}{2,8}){1,4}`,
].map((one) => `(?:${one})`).join('|'), 'g');
const PHONE_DIGITS = { min: 8, max: 15 };
const ISSUE_RE = /(?<![\p{L}\p{N}#])#[0-9A-Fa-f]*[0-9][0-9A-Fa-f]*(?![\p{L}\p{N}])/gu;
const GLUED_NUMBER = new RegExp(`${DIGIT}|[-/.,٫]`);

const RTL_ALPHABET = /[\u0590-\u05ff\u0620-\u064a\u066e-\u06d3\u06fa-\u08ff\ufb1d-\ufdff\ufe70-\ufefc]/;
/** a number after the phrase, with a sign and a space between: it belongs to the Persian text */
const NUMBER_AFTER = new RegExp(`^(?:\\s*[:=(]\\s*|\\s+[-–]\\s+)${DIGIT}`);
const PUNCTUATION_END = /[.,:;!?…]+$/;
const PUNCTUATION_START = /^[,:;!?…]+/;
const SIGNS_START = /^[^\p{L}\p{N}\ufffc]+/u;
const SIGNS_END = /[^\p{L}\p{N}\ufffc)\]}"”’]+$/u;
const DASH_END = /[-–=&]+$/;
const PERSIAN_WORD_END = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc][)\]»!?]*$/;
const MARKDOWN_SIGNS = /[*_~]/;

interface Line {
  text: string;
  pairs: TextPairs;
  /** addresses: one piece, Persian letters included */
  urls: TextRange[];
  /** English link texts: what is written in one belongs to it, a full stop too */
  links: readonly TextRange[];
  /** raw Markdown: a sign at the edge of a word is formatting, not part of a name */
  raw: boolean;
}

const within = (ranges: readonly TextRange[], at: number): boolean => ranges.some(([from, to]) => at >= from && at < to);

function urlsOf(text: string): TextRange[] {
  return [...text.matchAll(URL_RE)].map((m): TextRange => {
    let url = m[0].replace(URL_TAIL, '');
    // «(https://a.com)»: the bracket around an address is not part of it
    while (url.endsWith(')') && url.split(')').length > url.split('(').length) url = url.slice(0, -1).replace(URL_TAIL, '');
    return [m.index, m.index + url.length];
  });
}

/** where English text cannot go on: Persian characters, and quotes and brackets that hold some */
function wallsOf({ text, pairs, urls }: Line): boolean[] {
  const walls: boolean[] = [];
  let count = 0;
  const persianBefore: number[] = [];
  for (let at = 0; at < text.length; at++) {
    const char = text.charAt(at);
    const wall = (RTL_LETTER.test(char) || char === ZWNJ) && !within(urls, at);
    walls.push(wall || char === '«' || char === '»' || (pairs.alone.has(at) && !within(urls, at)));
    persianBefore.push(count);
    if (wall) count++;
  }
  for (const [a, b] of pairs.partner) {
    if (a < b && persianBefore[a] !== persianBefore[b]) { walls[a] = true; walls[b] = true; }
  }
  return walls;
}

function trimmed(text: string, [from, to]: TextRange): TextRange {
  const piece = text.slice(from, to);
  return [from + piece.length - piece.trimStart().length, to - piece.length + piece.trimEnd().length];
}

/** the stretches between walls that hold English */
function stretchesOf(line: Line): TextRange[] {
  const out: TextRange[] = [];
  let from = -1;
  const walls = wallsOf(line);
  for (let at = 0; at <= line.text.length; at++) {
    const wall = walls[at] ?? true;
    if (!wall && from < 0) from = at;
    if (!wall || from < 0) continue;
    if (LATIN_LETTER.test(line.text.slice(from, at))) out.push(trimmed(line.text, [from, at]));
    from = -1;
  }
  return out;
}

const isWrapped = ({ pairs }: Line, [from, to]: TextRange): boolean => pairs.partner.get(from) === to - 1;
/** «What is this?»: everything between the two belongs to the phrase */
const isEnclosed = ({ text, pairs }: Line, [from, to]: TextRange): boolean => {
  const before = text.slice(0, from).trimEnd().length - 1;
  const after = text.length - text.slice(to).trimStart().length;
  return pairs.partner.get(before) === after;
};

/** drops words without English at the start: «- React», «5 React» */
function dropFirstWords({ text, pairs }: Line, [from, to]: TextRange): number {
  let start = from;
  for (;;) {
    const word = /^\S+\s+/.exec(text.slice(start, to))?.[0];
    if (!word || LATIN_LETTER.test(word)) return start;
    const opens = Array.from(word, (_, i) => start + i).some((at) => (pairs.partner.get(at) ?? -1) >= start + word.length);
    if (opens) return start;
    start += word.length;
  }
}

/** drops what follows the last English word, but for a number of its own: «App 15» */
function dropLastWords(text: string, [from, to]: TextRange): number {
  const piece = text.slice(from, to);
  const lastLatin = piece.length - 1 - Array.from(piece).reverse().join('').search(LATIN_LETTER);
  const wordEnd = lastLatin + 1 + (/^\S*/.exec(piece.slice(lastLatin + 1))?.[0].length ?? 0);
  const rest = piece.slice(wordEnd);
  const cut = /[:,]$/.test(piece.slice(0, wordEnd)) || /^\s+[-–:=]/.test(rest) || !/[0-9]/.test(rest);
  return cut ? from + wordEnd : from + piece.replace(/\s+[^A-Za-z0-9]+$/, '').length;
}

/** cuts a match off one end, but never a part of a link */
function cutEnd({ text, links }: Line, [from, to]: TextRange, pattern: RegExp): number {
  const cut = to - (pattern.exec(text.slice(from, to))?.[0].length ?? 0);
  return links.reduce((end, [a, b]) => (a < to && b > end ? Math.min(b, to) : end), cut);
}
function cutStart({ text, links }: Line, [from, to]: TextRange, pattern: RegExp): number {
  const cut = from + (pattern.exec(text.slice(from, to))?.[0].length ?? 0);
  return links.reduce((start, [a, b]) => (b > from && a < start ? Math.max(a, from) : start), cut);
}

/** the phrase inside a stretch, without the punctuation of the Persian sentence around it */
function phraseIn(line: Line, stretch: TextRange): TextRange {
  const { text } = line;
  if (isEnclosed(line, stretch)) return stretch;
  let [from, to] = stretch;
  from = dropFirstWords(line, [from, to]);
  to = dropLastWords(text, [from, to]);
  from = cutStart(line, [from, to], PUNCTUATION_START);
  if (!within(line.urls, to - 1)) {
    to = cutEnd(line, [from, to], PUNCTUATION_END);
    to = cutEnd(line, [from, to], DASH_END);
  }
  if (isWrapped(line, [from, to])) return trimmed(text, [from + 1, to - 1]);
  // a sign that touches a Persian letter is that word's: «فارسی/English», «گزارش (نهایی).md»
  if (PERSIAN_WORD_END.test(text.slice(0, from)) && !line.pairs.partner.has(from)) from = cutStart(line, [from, to], SIGNS_START);
  if (RTL_LETTER.test(text.charAt(to)) && !/[،؛؟]/.test(text.charAt(to))) to = cutEnd(line, [from, to], SIGNS_END);
  if (line.raw) {
    while (from < to && MARKDOWN_SIGNS.test(text.charAt(from))) from++;
    while (from < to && MARKDOWN_SIGNS.test(text.charAt(to - 1))) to--;
  }
  return [from, to];
}

/** would the browser put a part of this phrase on the wrong side? */
function needsHelp({ text, urls }: Line, [from, to]: TextRange): boolean {
  return !LATIN_LETTER.test(text.charAt(from)) || !/[\p{Script=Latin}0-9]/u.test(text.charAt(to - 1))
    || NUMBER_AFTER.test(text.slice(to)) || urls.some(([a, b]) => a < to && b > from && RTL_LETTER.test(text.slice(a, b)));
}

const phrasesOf = (line: Line): TextRange[] => stretchesOf(line).map((stretch) => phraseIn(line, stretch)).filter(([from, to]) => to > from);

/** the phrases the browser would shuffle; two with no Persian word between them («HTML، CSS») would swap places */
function shuffled(line: Line, all: readonly TextRange[]): TextRange[] {
  const touches = (a: TextRange | undefined, b: TextRange | undefined): boolean => !!a && !!b && !RTL_ALPHABET.test(line.text.slice(a[1], b[0]));
  return all.filter((one, i) => needsHelp(line, one) || touches(all[i - 1], one) || touches(one, all[i + 1]));
}

function isLongNumber(text: string, from: number, found: string): boolean {
  if (GLUED_NUMBER.test(text.charAt(from - 1)) || new RegExp(`^${DIGIT}|^[-/.]${DIGIT}`).test(text.slice(from + found.length))) return false;
  const digits = found.match(new RegExp(DIGIT, 'g'))?.length ?? 0;
  return digits >= PHONE_DIGITS.min || /^\S{4}-\S{1,2}-|^\S{1,2}-\S{1,2}-\S{4}$/.test(found);
}

function numbersOf(text: string): TextRange[] {
  const long = [...text.matchAll(NUMBER_RE)].filter((m) => isLongNumber(text, m.index, m[0]));
  return [...long, ...text.matchAll(ISSUE_RE)].map((m): TextRange => [m.index, m.index + m[0].length]);
}

/** a range inside or across a bigger one is dropped: the bigger one already keeps its order */
function outermost(ranges: TextRange[]): TextRange[] {
  const kept: TextRange[] = [];
  for (const r of ranges.sort((x, y) => (y[1] - y[0]) - (x[1] - x[0]))) {
    if (!kept.some(([from, to]) => r[0] < to && from < r[1])) kept.push(r);
  }
  return kept.sort((x, y) => x[0] - y[0]);
}

function rangesInLine(text: string, links: readonly TextRange[], raw: boolean): TextRange[] {
  const line: Line = { text, pairs: pairsOf(text), urls: urlsOf(text), links: links.filter(([from, to]) => !RTL_LETTER.test(text.slice(from, to))), raw };
  // an English line under a Persian one (Shift+Enter) keeps its order as a whole
  if (!RTL_LETTER.test(text)) {
    const whole = trimmed(text, [0, text.length]);
    return LATIN_LETTER.test(text) ? (needsHelp(line, whole) ? [whole] : []) : numbersOf(text);
  }
  const phrases = phrasesOf(line);
  const numbers = numbersOf(text).filter(([from]) => !within(phrases, from));
  return outermost([...shuffled(line, phrases), ...numbers]);
}

interface Options {
  /** ranges of link texts */
  links?: readonly TextRange[];
  /** the text sits in a right-to-left place even if it has no Persian letter itself */
  inRtl?: boolean;
}

/** The left-to-right parts of a block of text; a line break inside it is «\n». */
export function ltrRanges(text: string, { links = [], inRtl = false }: Options = {}): TextRange[] {
  if (!inRtl && !RTL_LETTER.test(text)) return [];
  const out: TextRange[] = [];
  let start = 0;
  for (const one of text.split('\n')) {
    const from = start;
    const own = links.map(([a, b]): TextRange => [a - from, b - from]);
    for (const [a, b] of rangesInLine(one, own, false)) out.push([from + a, from + b]);
    start += one.length + 1;
  }
  return out;
}

const CODE_SPAN_RE = /`[^`]*`/g;
/** a link with its address, and an HTML tag: each stays in one piece */
const MARKDOWN_PIECE_RE = /!?\[[^\]\n]*\]\([^)\n]*\)|<\/?[A-Za-z][^<>\n]*>/g;

/** The same for a line of raw Markdown: code is skipped, and a link stays in one piece, address included, as an HTML tag does. */
export function ltrRangesInSource(line: string): TextRange[] {
  if (!RTL_LETTER.test(line)) return [];
  const text = line.replace(CODE_SPAN_RE, (code) => HOLE.repeat(code.length));
  const pieces = [...text.matchAll(MARKDOWN_PIECE_RE)].map((m): TextRange => [m.index, m.index + m[0].length]);
  return rangesInLine(text, pieces, true);
}

/** the inside of every inline code in a line of raw Markdown */
export function codeSpansInSource(line: string): TextRange[] {
  return [...line.matchAll(CODE_SPAN_RE)].filter((m) => m[0].length > 2).map((m): TextRange => [m.index + 1, m.index + m[0].length - 1]);
}
