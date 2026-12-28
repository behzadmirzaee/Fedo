// The page width, in letters a line. Classic: one width for everything. Smart: a line that is easy to read, and a block that needs more gets it in a few steps.
import type { ColumnNeed } from './column-widths.js';

/** a line this many times the text size holds about as many letters as USUAL_LETTERS, Persian or English */
const TEXT_PER_SIZE = 34;
const USUAL_LETTERS = 75;
/** how long a line can be, in letters, for either kind of page */
export const LINE_LETTERS = { min: 55, max: 95, step: 5 } as const;
export const CLASSIC_LETTERS = { min: 55, max: 200, step: 5 } as const;
/** what the page's own margins take, left and right together (style.css) */
const PAGE_MARGINS = 128;
/** the sepia theme shows its text a little larger */
const SEPIA_EXTRA = 2;

/** How wide a block can get, as a share of the text. Steps, so blocks line up and a table doesn't creep while it is written in. */
export const WIDE_STEPS = { mid: 1.5, large: 2.25, full: Infinity } as const;
export type WideStep = keyof typeof WIDE_STEPS;
const STEPS: readonly WideStep[] = ['mid', 'large', 'full'];
/** a picture has one step of its own, whatever the length of a line (`--wide` in style.css and export.ts): a wider one would be too high for the window */
export type BlockStep = WideStep | 'picture';

/** a longer column wraps its text, so it asks for no more than this at the usual text size */
const COLUMN_MAX = 320;
const USUAL_SIZE = 17;
const TABLE_TRAY = 8;
/** the letters of code are this wide for their size, which is a share of the text's */
const CODE_LETTER = 0.6 * 0.9;
/** line numbers and padding of a code block */
const CODE_FRAME = 72;
const TAB = 4;

export interface WidthSettings { smartWidth: boolean; lineLetters: number; classicLetters: number; fontSize: number; theme: string }

/** the size the document's text is shown in */
export const textSize = ({ fontSize, theme }: Pick<WidthSettings, 'fontSize' | 'theme'>): number => fontSize + (theme === 'sepia' ? SEPIA_EXTRA : 0);

/** the width of a line of so many letters */
export const textWidth = (size: number, letters: number): number => Math.round(size * TEXT_PER_SIZE * letters / USUAL_LETTERS);

/** the page with its margins */
export const pageWidthNow = (settings: WidthSettings): number => textWidth(textSize(settings), settings.smartWidth ? settings.lineLetters : settings.classicLetters) + PAGE_MARGINS;

/** the classic line that comes nearest to a page this wide */
export function classicLettersFor(page: number, size: number): number {
  const { min, max, step } = CLASSIC_LETTERS;
  const letters = (page - PAGE_MARGINS) * USUAL_LETTERS / (size * TEXT_PER_SIZE);
  return Math.min(max, Math.max(min, Math.round(letters / step) * step));
}

/** the first step that holds `need`; null when it fits in `own`, the width the block has by itself (less than the text's inside a list) */
export function wideStep(need: number, text: number, own = text): WideStep | null {
  if (need <= own) return null;
  return STEPS.find((step) => need <= text * WIDE_STEPS[step]) ?? null;
}
export const widestStep = (steps: readonly (WideStep | null)[]): WideStep | null => STEPS.findLast((step) => steps.includes(step)) ?? null;

export function tableNeed(columns: readonly ColumnNeed[], size: number): number {
  if (columns.length < 2) return 0;
  const most = COLUMN_MAX * size / USUAL_SIZE;
  return columns.reduce((sum, column) => sum + Math.min(column.natural, most), TABLE_TRAY);
}

export function codeNeed(source: string, size: number): number {
  const letters = source.split('\n').reduce((most, line) => Math.max(most, line.replaceAll('\t', ' '.repeat(TAB)).length), 0);
  return letters ? letters * size * CODE_LETTER + CODE_FRAME : 0;
}

/** a portrait picture would only get taller than the window */
export const pictureNeed = (width: number, height: number): number => (width > height ? width : 0);
