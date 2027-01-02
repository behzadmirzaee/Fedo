// The page width used to be kept in pixels (`pageWidth`); since the classic width it is in letters a line.
import { classicLettersFor, textSize } from './smart-width.js';
import type { Settings } from './types.js';

/** what Fedo started with */
const USUAL_PAGE = 860;

/** the classic width that keeps the page about as wide as it was */
export function widthInLetters({ pageWidth }: Record<string, unknown>, look: Pick<Settings, 'fontSize' | 'theme'>): Pick<Settings, 'classicLetters'> {
  return { classicLetters: classicLettersFor(typeof pageWidth === 'number' ? pageWidth : USUAL_PAGE, textSize(look)) };
}
