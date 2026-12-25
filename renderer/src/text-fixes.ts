// The patterns of the ready-made fixes in the find bar.
const FA_DIGITS = '۰۱۲۳۴۵۶۷۸۹';

/**
 * A whole or decimal number, or a time. A version (3.5.0), a date with dots, an address on the network and a part of a
 * name are something else and stay as they are.
 */
export const LATIN_NUMBER = /(?<![A-Za-z0-9_./:#@-]|[0-9],)(?:[0-9]+(?::[0-9]+)+|[0-9]+(?:,[0-9]+)*(?:\.[0-9]+)?)(?![A-Za-z0-9_/@-]|[.,:][0-9])/g;
export const persianNumber = (number: string): string => number.replace(/[0-9]/g, (digit) => FA_DIGITS.charAt(Number(digit))).replace('.', '٫');

/** spaces before punctuation; the dot of «.env» and the colons of «:smile:» begin a word of their own */
export const SPACE_BEFORE_SIGN = / +(?=[،؛!؟?]|\.+(?:[\s"'’”»)\]*_،؛:!؟?]|$)|:(?![A-Za-z0-9_+-]+:))/g;

export interface TextChange {
  from: string;
  to: string;
}
const NEAR = 14;
/** what changes, together with the words it touches: `است .` becomes `است.` */
export function changeInWords(text: string, start: number, end: number, now: string): TextChange {
  const before = /\S*$/.exec(text.slice(Math.max(0, start - NEAR), start))?.[0] ?? '';
  const after = /^\S*/.exec(text.slice(end, end + NEAR))?.[0] ?? '';
  return { from: before + text.slice(start, end) + after, to: before + now + after };
}
