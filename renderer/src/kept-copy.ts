// A document saved in Telegram alone has no file to watch. Fedo's own copy of it is compared instead: another window,
// or a tab that came back, may have saved it since this tab read it (#190).
import * as z from 'zod/mini';
import type { DocumentHost } from './document-host.js';
import { textOf } from './document-text.js';
import { docKey } from './drafts.js';
import { t as tr } from './i18n.js';
import { beingWritten } from './outside-changes.js';
import { askMineOrNew } from './questions.js';
import { copyVersion } from './telegram.js';
import { toast } from './toast.js';
import type { Tab } from './types.js';
import { ICON } from './ui.js';

const api = window.api;

const Copy = z.object({ content: z.string(), version: z.string(), savedAt: z.number() });
type Copy = z.infer<typeof Copy>;

async function copyOf(id: string): Promise<Copy | null> {
  const read = Copy.safeParse(await api.tgCopy(id).catch(() => null));
  return read.success ? read.data : null;
}

export interface KeptCopies {
  /** when the copy has a text this tab has not seen: true if the document now shows that text */
  tookFromCopy(t: Tab): Promise<boolean>;
  /** brings every tab up to date with what was saved elsewhere */
  followCopies(): Promise<void>;
}

export function createKeptCopies(host: Pick<DocumentHost, 'tabs' | 'setContent' | 'catchUp' | 'contentChanged'>, nameOf: (t: Tab) => string): KeptCopies {
  /** one look, and one question, at a time for each document */
  const underWay = new WeakMap<Tab, Promise<boolean>>();
  function tookFromCopy(t: Tab): Promise<boolean> {
    const known = underWay.get(t);
    if (known) return known;
    const look = compare(t).finally(() => underWay.delete(t));
    underWay.set(t, look);
    return look;
  }
  async function compare(t: Tab): Promise<boolean> {
    if (t.path || t.telegramId === undefined) return false;
    const copy = await copyOf(t.telegramId);
    if (!copy || copy.version === t.keptVersion || !host.tabs().includes(t)) return false;
    host.catchUp(t);
    if (copy.content === textOf(t)) {
      t.keptVersion = copy.version;
      t.baseline = copy.content;
      host.contentChanged(t, copy.content);
      return false;
    }
    return t.dirty ? askMineOrCopy(t, copy) : show(t, copy);
  }
  async function show(t: Tab, copy: Copy): Promise<boolean> {
    if (t.md !== t.lastSnap) await api.historyAdd(docKey(t), t.md, 'auto').catch(() => {});
    replace(t, copy);
    await api.historyAdd(docKey(t), t.md, 'external').catch(() => {});
    t.lastSnap = t.md;
    toast(tr('toast.updatedElsewhere', { name: nameOf(t) }), 'info', { icon: ICON.refresh });
    return true;
  }
  async function askMineOrCopy(t: Tab, copy: Copy): Promise<boolean> {
    const loadCopy = await askMineOrNew(nameOf(t), copy.savedAt, 'window');
    // the one that goes stays among the versions
    await api.historyAdd(docKey(t), loadCopy ? textOf(t) : copy.content, loadCopy ? 'auto' : 'external').catch(() => {});
    if (loadCopy) replace(t, copy); else t.keptVersion = copy.version;
    return !!loadCopy;
  }
  function replace(t: Tab, copy: Copy): void {
    clearTimeout(t.saveTimer);
    t.keptVersion = copy.version;
    host.setContent(t, copy.content, { asSaved: true });
  }
  function isBehind(t: Tab): boolean {
    if (beingWritten.has(t)) return false;
    const version = copyVersion(t);
    return version !== undefined && (t.keptVersion === undefined || (version !== null && version !== t.keptVersion));
  }
  async function followCopies(): Promise<void> {
    for (const t of host.tabs().filter(isBehind)) await tookFromCopy(t);
  }
  return { tookFromCopy, followCopies };
}
