// The «smart» page width: text keeps a line that is easy to read, and a block that needs more gets it in a few steps.
import type { ColumnNeed } from './column-widths.js';

/** a line this many times the text size holds about 75 letters, Persian or English */
const TEXT_PER_SIZE = 34;
/** what the page's own margins take, left and right together (style.css) */
const PAGE_MARGINS = 128;
/** the sepia theme shows its text a little larger */
const SEPIA_EXTRA = 2;

/** How wide a block can get, as a share of the text. Steps, so blocks line up and a table doesn't creep while it is written in. */
export const WIDE_STEPS = { mid: 1.5, large: 2.25, full: Infinity } as const;
export type WideStep = keyof typeof WIDE_STEPS;
const STEPS: readonly WideStep[] = ['mid', 'large', 'full'];

/** a longer column wraps its text, so it asks for no more than this at the usual text size */
const COLUMN_MAX = 320;
const USUAL_SIZE = 17;
const TABLE_TRAY = 8;
/** the letters of code are this wide for their size, which is a share of the text's */
const CODE_LETTER = 0.6 * 0.9;
/** line numbers and padding of a code block */
const CODE_FRAME = 72;
const TAB = 4;

export interface WidthSettings { smartWidth: boolean; pageWidth: number; fontSize: number; theme: string }

/** the size the document's text is shown in */
export const textSize = ({ fontSize, theme }: Pick<WidthSettings, 'fontSize' | 'theme'>): number => fontSize + (theme === 'sepia' ? SEPIA_EXTRA : 0);

export const smartText = (size: number): number => Math.round(size * TEXT_PER_SIZE);

/** the page with its margins, whether chosen or smart */
export const pageWidthNow = (settings: WidthSettings): number => (settings.smartWidth ? smartText(textSize(settings)) + PAGE_MARGINS : settings.pageWidth);

/** the first step that holds `need`; null when the text's own width does. Nothing goes past `widest`. */
export function wideStep(need: number, text: number, widest: WideStep = 'full'): WideStep | null {
  if (need <= text) return null;
  return STEPS.find((step) => step === widest || need <= text * WIDE_STEPS[step]) ?? null;
}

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
