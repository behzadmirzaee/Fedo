// Finding a setting: Persian and Arabic letters, Persian and Latin digits, spaces and half-spaces count as the same.
// Folding never changes the length of a text, so a place in the folded text is the same place in the shown one.

export interface Findable {
  label: string;
  hint?: string;
  /** more words it can be found by */
  words?: string;
}
/** where the words were found in the label; null when they are in the hint, the extra words or the page's name */
export type LabelRange = { from: number; to: number } | null;
export interface Found<T> {
  item: T;
  range: LabelRange;
}

const PERSIAN_ZERO = 0x06f0;
const ARABIC_ZERO = 0x0660;
const SEPARATORS = /[\u200c\u00a0«»“”"()[\]؛،؟:.,/·]/;

function foldLetter(letter: string): string {
  const code = letter.charCodeAt(0);
  if (code >= PERSIAN_ZERO && code <= PERSIAN_ZERO + 9) return String(code - PERSIAN_ZERO);
  if (code >= ARABIC_ZERO && code <= ARABIC_ZERO + 9) return String(code - ARABIC_ZERO);
  if (letter === 'ي' || letter === 'ى') return 'ی';
  if (letter === 'ك') return 'ک';
  if (SEPARATORS.test(letter)) return ' ';
  const lower = letter.toLowerCase();
  return lower.length === letter.length ? lower : letter;
}
export const foldText = (text: string): string => Array.from({ length: text.length }, (_, i) => foldLetter(text.charAt(i))).join('');

const startsWord = (folded: string, query: string): boolean => ` ${folded}`.includes(` ${query}`);

/** the settings of one page that match, those with the words in their label first; every one when the page's own name matches */
export function findSettings<T extends Findable>(pageName: string, items: readonly T[], typed: string): Found<T>[] {
  const query = foldText(typed).trim();
  if (!query) return [];
  const wholePage = startsWord(foldText(pageName), query);
  const inLabel: Found<T>[] = [];
  const elsewhere: Found<T>[] = [];
  for (const item of items) {
    const from = foldText(item.label).indexOf(query);
    if (from >= 0) inLabel.push({ item, range: { from, to: from + query.length } });
    else if (wholePage || startsWord(foldText(`${item.hint ?? ''} ${item.words ?? ''}`), query)) elsewhere.push({ item, range: null });
  }
  return [...inLabel, ...elsewhere];
}
