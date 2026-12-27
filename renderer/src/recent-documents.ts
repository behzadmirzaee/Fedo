// The «recent» list as it is remembered, and the rows made of it. No DOM, no app state.
import { RECENT_MAX } from './default-settings.js';
import { samePath } from './file-names.js';
import { telegramAddress, telegramIdIn } from './telegram-address.js';
import type { SyncedFile } from './telegram-state.js';
import type { RecentFile, Shelved } from './types.js';

export interface RecentRow {
  /** its file; null when it has none */
  path: string | null;
  time: number;
  /** in Telegram alone */
  telegram?: { id: string; name: string };
  /** unsaved work of a closed tab */
  left?: Shelved | undefined;
}

/** the list with this document as its newest; `former`: the address it does not have any more */
export function withRecent(recent: readonly RecentFile[], entry: RecentFile, former?: string): RecentFile[] {
  return [entry, ...recent.filter(({ path }) => !samePath(path, entry.path) && !samePath(path, former))].slice(0, RECENT_MAX);
}

/** under what name a row is in the list; null for one that is only there for its unsaved work */
export const recentAddress = (row: RecentRow): string | null => row.path ?? (row.telegram ? telegramAddress(row.telegram.id) : null);

/**
 * The files and documents opened lately and those closed before they were saved, the latest first.
 * @param known what main knows of the documents in Telegram
 */
export function recentRowsOf(recent: readonly RecentFile[], shelved: readonly Shelved[], known: readonly SyncedFile[]): RecentRow[] {
  const listed = recent.flatMap(({ path, time, name }): RecentRow[] => {
    const id = telegramIdIn(path);
    if (id === undefined) return [{ path, time, left: shelved.find((x) => samePath(x.path, path)) }];
    const file = known.find((x) => x.id === id);
    // it has a file by now, and that one is in the list
    if (file && !file.draft && recent.some((x) => samePath(x.path, file.path))) return [];
    return [{ path: null, time, telegram: { id, name: file?.name ?? name ?? '' }, left: shelved.find((x) => x.fromTelegram && x.telegramId === id) }];
  });
  const others = shelved.filter((x) => !listed.some((row) => row.left === x)).map((left): RecentRow => ({ path: left.path, time: left.closedAt, left }));
  return [...listed, ...others].sort((a, b) => b.time - a.time);
}

/** the text that says where a document without a file is */
export function placeOf({ left, telegram }: RecentRow, known: readonly SyncedFile[]): 'recent.inBoth' | 'recent.onlyInFedo' | 'telegram.open.onlyThere' {
  const file = known.find((x) => x.id === (left?.telegramId ?? telegram?.id));
  if (left) return file?.sent ? 'recent.inBoth' : 'recent.onlyInFedo';
  if (!file?.kept || file.sent) return 'telegram.open.onlyThere';
  // without a connection Fedo's copy is what opens; a message sent earlier is still in its chat
  return file.sentAt ? 'recent.inBoth' : 'recent.onlyInFedo';
}
