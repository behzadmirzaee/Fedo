// Which documents were left in safe mode, so they open in it again. No DOM, no app state.
import { posKey } from './file-names.js';
import { telegramAddress } from './telegram-address.js';
import type { Tab } from './types.js';

const LOCKED_MAX = 500;

/** under what name safe mode is remembered: the document's file, or its id in Telegram; null when it has neither */
export function lockKey(tab: Pick<Tab, 'path' | 'telegramId'>): string | null {
  if (tab.path) return posKey(tab.path);
  return tab.telegramId === undefined ? null : telegramAddress(tab.telegramId);
}

/** the remembered names, with this one added or taken out */
export function withLock(locked: readonly string[], key: string | null, on: boolean): string[] {
  const others = locked.filter((other) => other !== key);
  return (on && key !== null ? [...others, key] : others).slice(-LOCKED_MAX);
}

/**
 * The remembered names once a document got a new one. What was remembered for an earlier document of that name is over.
 * @param left the name it does not have any more; null when its old file stays
 */
export function withNewName(locked: readonly string[], left: string | null, tab: Pick<Tab, 'path' | 'telegramId' | 'locked'>): string[] {
  return withLock(withLock(locked, left, false), lockKey(tab), !!tab.locked);
}
