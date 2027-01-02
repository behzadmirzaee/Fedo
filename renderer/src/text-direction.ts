// Which way a piece of text reads. Every part of Fedo asks here, so a line looks the same everywhere.

import { isPhoneNumber } from './long-numbers.js';

export type TextDir = 'rtl' | 'ltr';

/** any Persian, Arabic or Hebrew letter, digit or mark: it makes its whole line right-to-left */
export const RTL_LETTER = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc]/;
export const LATIN_LETTER = /\p{Script=Latin}/u;
const ANY_LETTER = /\p{L}/u;
const CODE_SIGN = /[=;{}<>\\:_$"'`]|--/;
/** one word with a slash: «docs/گزارش.md» */
const PATH = /^\S*\/\S*$/;

/** Any Persian letter makes the text right-to-left, whatever it starts with; null when it has no letters. */
export function dirOfText(text: string): TextDir | null {
  if (RTL_LETTER.test(text)) return 'rtl';
  return ANY_LETTER.test(text) ? 'ltr' : null;
}

/** a file tree drawn with lines: «├── app.ts   فایل اصلی» */
const TREE_LINE = /^\s*(?:[\u2500-\u257f]|[|+`\\]--)/;

/** A line of a plain-text block follows its own words; a drawn tree stays in one piece, whatever its notes are written in. */
export function dirOfPlainLine(line: string): TextDir | null {
  return TREE_LINE.test(line) ? 'ltr' : dirOfText(line);
}

/** Inline code: Persian text reads right-to-left too, unless it starts in English and is real code or a path, or it is a phone number. */
export function dirOfCode(code: string): TextDir {
  const persian = code.search(RTL_LETTER);
  if (persian < 0 || isPhoneNumber(code)) return 'ltr';
  const english = code.search(LATIN_LETTER);
  if (english < 0 || persian < english) return 'rtl';
  return CODE_SIGN.test(code) || PATH.test(code) ? 'ltr' : 'rtl';
}
