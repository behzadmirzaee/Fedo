// What is kept beside the text of an unsaved document (its draft), so it comes back as the document it was.
import * as z from 'zod/mini';
import { telegramAddress } from './telegram-address.js';
import type { Tab } from './types.js';

const DraftAbout = z.object({
  /** the file these changes belong to; none for a document that has no file yet */
  path: z.optional(z.string()),
  /** `fingerprint` of that file as it was when the changes were made; in Telegram alone, the version of Fedo's copy */
  base: z.optional(z.string()),
  /** in Telegram: its id in the main process's list */
  telegram: z.optional(z.string()),
  /** opened from there */
  fetched: z.optional(z.boolean()),
  /** with the smaller copies of its pictures */
  light: z.optional(z.boolean()),
  /** still as it was opened, nothing changed */
  clean: z.optional(z.boolean()),
  /** its tab was closed, and when: it waits in the «recent» lists (electron/drafts.js clears it after a while) */
  closed: z.optional(z.number()),
  /** what those lists call it */
  name: z.optional(z.string()),
  title: z.optional(z.string()),
  align: z.optional(z.string()),
});
export type DraftAbout = z.infer<typeof DraftAbout>;

export function parseDraftAbout(raw: unknown): DraftAbout {
  const read = DraftAbout.safeParse(raw);
  return read.success ? read.data : {};
}

const PRIME_A = 0x01000193;
const PRIME_B = 0x85ebca6b;
/** a short stand-in for a text, to tell later whether a file still holds it */
export function fingerprint(text: string): string {
  let a = 0x811c9dc5;
  let b = 0x9747b28c;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    a = Math.imul(a ^ code, PRIME_A);
    b = Math.imul(b ^ code, PRIME_B);
    b ^= b >>> 13;
  }
  return `${text.length.toString(36)}-${(a >>> 0).toString(36)}-${(b >>> 0).toString(36)}`;
}

/** under what name its versions and Fedora's changes are kept: its file, or an id of its own while it has none (electron/doc-key.js) */
export function docKey(tab: Pick<Tab, 'path' | 'draftId' | 'telegramId' | 'fromTelegram'>): string {
  if (tab.path) return tab.path;
  return tab.fromTelegram && tab.telegramId !== undefined ? telegramAddress(tab.telegramId) : `draft:${tab.draftId ?? 'none'}`;
}

type Unsaved = Pick<Tab, 'path' | 'dirty' | 'diskContent' | 'telegramId' | 'fromTelegram' | 'lightImages' | 'keptVersion'>;

/** whether closing Fedo now would lose `text` */
export function needsDraft(tab: Unsaved, text: string): boolean {
  if (tab.path) return tab.dirty;
  return text.trim() !== '' && (tab.dirty || tab.telegramId !== undefined);
}

export function draftAbout(tab: Unsaved): DraftAbout {
  if (tab.path) return { path: tab.path, base: fingerprint(tab.diskContent) };
  return tab.telegramId === undefined ? {} : { telegram: tab.telegramId, fetched: !!tab.fromTelegram, light: !!tab.lightImages, base: tab.keptVersion, clean: !tab.dirty };
}
