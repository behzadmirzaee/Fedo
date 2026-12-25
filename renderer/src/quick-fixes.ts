// The ready-made fixes of the find bar: what each one changes, and how its menu is put together.
import { getLang, t } from './i18n.js';
import {
  CURLY_QUOTE, LATIN_NUMBER, REPEATED_WORD, RTL, SIGN, SPACE_BEFORE_SIGN, STRAIGHT_QUOTE, THREE_DOTS, UNSEEN_MARK,
  curlyQuotes, hasMoreThanUnseen, isEllipsis, isStraySpace, missesSpace, onlyOnce, persianNumber, straightQuote, withoutUnseen,
} from './text-fixes.js';

/** where a match is: `block` is the whole paragraph, with code and links blanked out */
export interface FixPlace {
  block: string;
  at: number;
}
export interface FixRule {
  regex: RegExp;
  /** null leaves the match alone */
  replace: (match: RegExpExecArray, place: FixPlace) => string | null;
  /** asked once for each paragraph */
  when?: (blockText: string) => boolean;
}
interface Named {
  readonly id: string;
  readonly label: string;
  readonly sample: string;
}
export interface RuleFix extends Named {
  readonly rule: FixRule;
  /** what it changes cannot be seen, so there is nothing to show before it runs */
  readonly unseen?: boolean;
}
/** only finds, and leaves the change to the person */
export interface FindFix extends Named {
  readonly find: string;
  readonly name: string;
}
export type QuickFix = RuleFix | FindFix;

const PERSIAN_ONLY = /[پچژگیک]/; // پ چ ژ گ ی ک: the block is Persian, not Arabic
const FA_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
// eslint-disable-next-line no-misleading-character-class -- the combining marks are matched on their own
const ARABIC_ONLY = /[\u0629\u0649\u0625\u0623\u064B-\u0650]/; // ة ى إ أ and Arabic vowel marks
// Persian if it has letters only Persian uses, or is right-to-left without Arabic-only letters
const isPersian = (text: string): boolean => PERSIAN_ONLY.test(text) || (RTL.test(text) && !ARABIC_ONLY.test(text) && !/[\u064A\u0643]/.test(text));
const isEnglish = (text: string): boolean => !RTL.test(text);

/** for text in any language */
const GENERAL: readonly QuickFix[] = [
  {
    id: 'double-space', get label() { return t('find.preset.doubleSpace'); }, get sample() { return t('find.preset.doubleSpaceSample'); },
    rule: { regex: / {2,}/g, replace: () => ' ' },
  },
  {
    id: 'space-before-punct', get label() { return t('find.preset.spaceBeforePunct'); }, get sample() { return t('find.preset.spaceBeforePunctSample'); },
    rule: { regex: SPACE_BEFORE_SIGN, replace: ([spaces], { block, at }) => (isStraySpace(block, at, at + spaces.length) ? '' : null) },
  },
  {
    id: 'space-after-punct', get label() { return t('find.preset.spaceAfterPunct'); }, get sample() { return t('find.preset.spaceAfterPunctSample'); },
    rule: { regex: SIGN, replace: ([sign], { block, at }) => (missesSpace(block, at) ? `${sign} ` : null) },
  },
  {
    id: 'ellipsis', get label() { return t('find.preset.ellipsis'); }, get sample() { return t('find.preset.ellipsisSample'); },
    rule: { regex: THREE_DOTS, replace: (_match, { block, at }) => (isEllipsis(block, at) ? '…' : null) },
  },
  {
    id: 'unseen-marks', get label() { return t('find.preset.unseenMarks'); }, get sample() { return t('find.preset.unseenMarksSample'); }, unseen: true,
    rule: { regex: UNSEEN_MARK, replace: ([mark], { at }) => withoutUnseen(mark, at), when: hasMoreThanUnseen },
  },
];
const ENGLISH: readonly QuickFix[] = [
  {
    id: 'curly-quotes', get label() { return t('find.preset.curlyQuotes'); }, get sample() { return t('find.preset.curlyQuotesSample'); },
    rule: { regex: STRAIGHT_QUOTE, replace: (_match, { block, at }) => curlyQuotes(block).charAt(at), when: isEnglish },
  },
  {
    id: 'straight-quotes', get label() { return t('find.preset.straightQuotes'); }, get sample() { return t('find.preset.straightQuotesSample'); },
    rule: { regex: CURLY_QUOTE, replace: ([quote]) => straightQuote(quote), when: isEnglish },
  },
  {
    id: 'repeated-word', get label() { return t('find.preset.repeatedWord'); }, get sample() { return t('find.preset.repeatedWordSample'); },
    rule: { regex: REPEATED_WORD, replace: ([, first = '', others = '']) => onlyOnce(first, others), when: isEnglish },
  },
];
const CHECKS: readonly QuickFix[] = [
  { id: 'find-emdash', get label() { return t('find.preset.emDash'); }, get sample() { return t('find.preset.emDashSample'); }, find: '\u2014', get name() { return t('find.preset.emDashName'); } },
];
const PERSIAN: readonly QuickFix[] = [
  {
    id: 'heh-hamza', get label() { return t('find.preset.hehHamza'); }, get sample() { return t('find.preset.hehHamzaSample'); },
    rule: { regex: /هٔ|ۀ/g, replace: () => 'ه' },
  },
  {
    id: 'arabic-yk', get label() { return t('find.preset.arabicYk'); }, get sample() { return t('find.preset.arabicYkSample'); },
    rule: { regex: /[يك]/g, replace: ([letter]) => (letter === 'ي' ? 'ی' : 'ک'), when: (text) => PERSIAN_ONLY.test(text) },
  },
  {
    id: 'digits-fa', get label() { return t('find.preset.digitsFa'); }, get sample() { return t('find.preset.digitsFaSample'); },
    rule: { regex: LATIN_NUMBER, replace: ([number]) => persianNumber(number), when: isPersian },
  },
  {
    id: 'digits-en', get label() { return t('find.preset.digitsEn'); }, get sample() { return t('find.preset.digitsEnSample'); },
    rule: {
      regex: /[۰-۹٠-٩]+/g,
      replace: ([number]) => number.replace(/[۰-۹]/g, (d) => String(FA_DIGITS.indexOf(d))).replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660)),
      when: (text) => !RTL.test(text.replace(/[۰-۹٠-٩]/g, '')),
    },
  },
];

export interface FixMenu {
  /** how many places a fix would change; null when that cannot be known now */
  countOf: (fix: QuickFix) => number | null;
  matches: (count: number) => string;
  run: (fix: QuickFix) => unknown;
  isPersianOpen: () => boolean;
  togglePersian: () => void;
  note: string;
}
/**
 * The rows of the menu. The Persian fixes always stand first in the Persian interface; in any other, a switch at the
 * end brings them in, and until then tells how many places they would change.
 */
export function quickFixMenu({ countOf, matches, run, isPersianOpen, togglePersian, note }: FixMenu): unknown[] {
  let inPersian = 0;
  const row = (fix: QuickFix) => {
    const count = countOf(fix);
    if (PERSIAN.includes(fix)) inPersian += count ?? 0;
    return { label: fix.label, count: count === null ? null : count ? matches(count) : t('find.none'), quiet: count === 0, disabled: count === 0, run: () => run(fix) };
  };
  const shared = [...GENERAL.map(row), 'sep', ...ENGLISH.map(row), 'sep', ...CHECKS.map(row)];
  const persian = PERSIAN.map(row);
  if (getLang() === 'fa') return [...persian, 'sep', ...shared, { note }];
  return [...shared, 'sep',
    { label: t('find.presetsPersian'), count: inPersian ? matches(inPersian) : null, switch: isPersianOpen, run: togglePersian, more: () => persian }, { note }];
}
