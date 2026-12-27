// Names and paths of files: comparing them, and making one for a document that has none. No DOM, no app state.
import { getLang, t as tr } from './i18n.js';
import { cleanName, nameFromText } from './name-from-text.js';
import { telegramAddress } from './telegram-address.js';
import type { Tab } from './types.js';

type Path = string | null | undefined;

export const samePath = (a: Path, b: Path): boolean => !!a && !!b && posKey(a) === posKey(b);
/** a path as the key of what is remembered for its file */
export const posKey = (p: string): string => p.replace(/\\/g, '/').toLowerCase();
/** under what name safe mode and the place in a document are remembered: its file, or its id in Telegram; null when it has neither */
export function memoryKey(tab: Pick<Tab, 'path' | 'telegramId'>): string | null {
  if (tab.path) return posKey(tab.path);
  return tab.telegramId === undefined ? null : telegramAddress(tab.telegramId);
}
/** the file the document has, or a name for it from its title or its text */
export function suggestedName(t: Pick<Tab, 'path' | 'title' | 'md'>): string {
  return t.path ?? `${cleanName(t.title ?? '') || nameFromText(t.md) || tr('doc.untitled')}.md`;
}
/** Date + time with Latin digits (Jalali in Persian UI, Gregorian in English UI), safe for file names */
export function timeStamp(d = new Date()): string {
  const cal = getLang() === 'en' ? 'en-US-u-ca-gregory-nu-latn' : 'en-US-u-ca-persian-nu-latn';
  const parts = Object.fromEntries(new Intl.DateTimeFormat(cal, { year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(d).map((x) => [x.type, x.value]));
  const pad = (n: number): string => String(n).padStart(2, '0');
  return `${parts.year ?? ''}-${parts.month ?? ''}-${parts.day ?? ''}_${pad(d.getHours())}-${pad(d.getMinutes())}`;
}
export const STAMP_RE = /[ _-]?\d{4}-\d{2}-\d{2}_\d{2}-\d{2}$/;
/** the other tabs of these with the same file */
export const othersWith = (tabs: readonly Tab[], path: string, t: Tab): Tab[] => tabs.filter((x) => x !== t && samePath(x.path, path));
