// The page width used to be kept in pixels (`pageWidth`); since the classic width it is in letters a line.
import { FEDO_DOC } from './default-settings.js';
import { classicLettersFor, textSize } from './smart-width.js';
import type { Settings } from './types.js';

/** what Fedo started with */
const USUAL_PAGE = 860;
const pageOf = (kept: unknown): number => (typeof kept === 'object' && kept !== null && 'pageWidth' in kept && typeof kept.pageWidth === 'number' ? kept.pageWidth : USUAL_PAGE);

/** the classic width that keeps the page, and the person's own default, about as wide as they were */
export function widthInLetters(disk: Record<string, unknown>, { fontSize, theme, userDefaults }: Pick<Settings, 'fontSize' | 'theme' | 'userDefaults'>): Partial<Settings> {
  const classicLetters = classicLettersFor(pageOf(disk), textSize({ fontSize, theme }));
  if (!userDefaults) return { classicLetters };
  const own = classicLettersFor(pageOf(userDefaults), textSize({ fontSize: userDefaults.fontSize ?? FEDO_DOC.fontSize, theme }));
  const { pageWidth: _old, ...rest }: { pageWidth?: unknown } & typeof userDefaults = userDefaults;
  return { classicLetters, userDefaults: { ...rest, classicLetters: own } };
}
