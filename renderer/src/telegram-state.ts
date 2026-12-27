// «Save to Telegram» as the page sees it: what main reports, and what each document shows because of it.
import * as z from 'zod/mini';
import type { Tab } from './types.js';

const SyncedFile = z.object({
  id: z.string(),
  path: z.string(),
  name: z.string(),
  /** it has no file yet: `path` is its draft */
  draft: z.boolean(),
  /** saved in Telegram alone, by choice: `path` is Fedo's own copy */
  kept: z.boolean(),
  /** stands for the text of that copy; null when it was saved by an older Fedo */
  version: z.nullable(z.string()),
  /** the person's own choice for this document; null follows the scope */
  on: z.nullable(z.boolean()),
  pending: z.boolean(),
  sending: z.boolean(),
  /** it has a message in the connected chat */
  sent: z.boolean(),
  sentAt: z.number(),
  /** pictures that went along, and those that could not */
  images: z.number(),
  skipped: z.array(z.object({ name: z.string(), why: z.enum(['missing', 'unreadable', 'space']) })),
  error: z.nullable(z.enum(['big', 'missing', 'bad'])),
});
export type SyncedFile = z.infer<typeof SyncedFile>;

const TelegramState = z.object({
  enabled: z.boolean(),
  scope: z.enum(['mine', 'all']),
  bot: z.nullable(z.string()),
  owner: z.nullable(z.string()),
  pairing: z.nullable(z.object({ link: z.string(), expiresAt: z.number(), status: z.enum(['wait', 'offline', 'expired', 'conflict']) })),
  halted: z.nullable(z.enum(['token', 'blocked'])),
  offline: z.boolean(),
  retryAt: z.number(),
  waiting: z.number(),
  lastSentAt: z.number(),
  files: z.array(SyncedFile),
});
export type TelegramState = z.infer<typeof TelegramState>;

export const TELEGRAM_OFF: TelegramState = {
  enabled: false, scope: 'mine', bot: null, owner: null, pairing: null, halted: null, offline: false, retryAt: 0, waiting: 0, lastSentAt: 0, files: [],
};

export function parseTelegramState(raw: unknown): TelegramState {
  const read = TelegramState.safeParse(raw);
  return read.success ? read.data : TELEGRAM_OFF;
}

/** switched on, with a bot and a chat */
export const isConnected = (state: TelegramState): boolean => state.enabled && state.bot !== null && state.owner !== null;

const pathKey = (path: string): string => path.replace(/\\/g, '/').toLowerCase();
type Doc = Pick<Tab, 'path' | 'telegramId' | 'syncOnSave'>;

/** what main knows about a document; nothing when it was never sent or switched on */
export function fileOf(state: TelegramState, doc: Doc): SyncedFile | undefined {
  if (doc.telegramId !== undefined) return state.files.find((file) => file.id === doc.telegramId);
  if (doc.path === null) return undefined;
  const key = pathKey(doc.path);
  return state.files.find((file) => pathKey(file.path) === key);
}

/** Fedo's copy or its message holds a saved text: without its unsaved changes the document is still there */
export function savedInTelegram(state: TelegramState, { telegramId, fromTelegram }: Pick<Tab, 'telegramId' | 'fromTelegram'>): boolean {
  if (telegramId === undefined || !fromTelegram) return false;
  const file = state.files.find(({ id }) => id === telegramId);
  return !!file && (file.kept || file.sent);
}

/** whether saving the document also sends it to Telegram */
export function isSynced(state: TelegramState, doc: Doc): boolean {
  return fileOf(state, doc)?.on ?? doc.syncOnSave ?? state.scope === 'all';
}

export type SyncMark = 'sent' | 'sending' | 'waiting' | 'failed';

/** where a document stands; null when it is not kept up to date in Telegram */
export function syncMarkOf(state: TelegramState, doc: Doc): SyncMark | null {
  const file = isConnected(state) && isSynced(state, doc) ? fileOf(state, doc) : undefined;
  if (!file) return null;
  if (file.error || (file.pending && state.halted)) return 'failed';
  if (file.pending) return state.offline ? 'waiting' : 'sending';
  return file.sent ? 'sent' : null;
}

/** the documents saved in Telegram alone: Fedo has a copy of each, so they open without a connection too */
export const keptFiles = (state: TelegramState): SyncedFile[] => state.files.filter((file) => file.kept);

export const failedFiles = (state: TelegramState): SyncedFile[] => state.files.filter((file) => file.error !== null);

/** one word for the whole queue, for the status bar and its card */
export type SyncSummary = 'token' | 'blocked' | 'offline' | 'sending' | 'failed' | 'synced';
export function syncSummary(state: TelegramState): SyncSummary {
  if (state.halted) return state.halted;
  if (state.waiting > 0) return state.offline ? 'offline' : 'sending';
  return failedFiles(state).length > 0 ? 'failed' : 'synced';
}
