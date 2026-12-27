// Which documents were left in safe mode, so they open in it again. No DOM, no app state.
import { memoryKey } from './file-names.js';
import type { Tab } from './types.js';

const LOCKED_MAX = 500;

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
  return withLock(withLock(locked, left, false), memoryKey(tab), !!tab.locked);
}
