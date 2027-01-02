// Numbers written in groups that must not trade places in a Persian line: phone and card numbers, dates. Pure text in, ranges out.

export const DIGIT = '[0-9۰-۹٠-٩]';
const ZERO = '[0۰٠]';

const DATES = [
  `${DIGIT}{4}-${DIGIT}{1,2}-${DIGIT}{1,2}`,
  `${DIGIT}{1,2}-${DIGIT}{1,2}-${DIGIT}{4}`,
];
const MORE_GROUPS = `(?:[ -]?${DIGIT}{2,8}){1,4}`;
const PHONES_AND_CARDS = [
  `${DIGIT}{4}([ -])${DIGIT}{4}\\1${DIGIT}{4}\\1${DIGIT}{4}`,
  `\\(${ZERO}${DIGIT}{1,4}\\)${MORE_GROUPS}`,
  `(?:\\+${DIGIT}{1,3}|${ZERO}${DIGIT}{1,4})${MORE_GROUPS}`,
];
const anyOf = (patterns: readonly string[]): RegExp => new RegExp(patterns.map((one) => `(?:${one})`).join('|'), 'g');
const PHONE_RE = anyOf(PHONES_AND_CARDS);
const ANY_RE = anyOf([...DATES, ...PHONES_AND_CARDS]);

const PHONE_DIGITS = { min: 8, max: 15 };
const GLUED_NUMBER = new RegExp(`${DIGIT}|[-/.,٫]`);
const NUMBER_GOES_ON = new RegExp(`^${DIGIT}|^[-/.]${DIGIT}`);
const IS_DATE = /^\S{4}-\S{1,2}-|^\S{1,2}-\S{1,2}-\S{4}$/;

type NumberRange = [from: number, to: number];

function isLongNumber(text: string, from: number, found: string): boolean {
  if (GLUED_NUMBER.test(text.charAt(from - 1)) || NUMBER_GOES_ON.test(text.slice(from + found.length))) return false;
  const digits = found.match(new RegExp(DIGIT, 'g'))?.length ?? 0;
  return digits >= PHONE_DIGITS.min || IS_DATE.test(found);
}

const matchesOf = (text: string, pattern: RegExp): NumberRange[] =>
  [...text.matchAll(pattern)].filter((m) => isLongNumber(text, m.index, m[0])).map((m): NumberRange => [m.index, m.index + m[0].length]);

/** phone numbers, card numbers and full dates with dashes */
export const longNumbersIn = (text: string): NumberRange[] => matchesOf(text, ANY_RE);

/** phone and card numbers alone */
export const phoneNumbersIn = (text: string): NumberRange[] =>
  matchesOf(text, PHONE_RE).filter(([from, to]) => !IS_DATE.test(text.slice(from, to)));

/** «۰۹۱۲ ۳۴۵ ۶۷۸۹» and nothing else */
export function isPhoneNumber(text: string): boolean {
  const number = text.trim();
  const [first] = phoneNumbersIn(number);
  return !!first && first[0] === 0 && first[1] === number.length;
}
