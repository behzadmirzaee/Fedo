// Opening one document of the person's chat, from wherever it is now: its tab, its file, Fedo's copy or its message.
import type { DocumentHost } from './document-host.js';
import { t as tr } from './i18n.js';
import type { Opening } from './open-document.js';
import { SEND_ICON, tabOfTelegram, telegramConnected, telegramState } from './telegram.js';
import { UNREACHABLE, readFromTelegram } from './telegram-open.js';
import type { SyncedFile } from './telegram-state.js';
import { retryAction, toast } from './toast.js';
import type { Tab, ToastAction } from './types.js';
import { ICON, nameOnly } from './ui.js';

const api = window.api;

interface ChatDocument {
  id: string;
  name: string;
}
export interface TelegramDocuments {
  /** the document as it was saved last, whichever tab or window did that; null when Fedo has no copy of it */
  openKept(id: string): Promise<Tab | null>;
  /** the same, but it is fetched from the chat when it is not here; says so when that fails */
  openFromChat(doc: ChatDocument): Promise<void>;
}

const knownFile = (id: string): SyncedFile | undefined => telegramState().files.find((x) => x.id === id);

export function createTelegramDocuments(host: DocumentHost, { openPath }: Pick<Opening, 'openPath'>): TelegramDocuments {
  const opening = new Set<string>();

  function showOpen(id: string): Tab | null {
    const open = tabOfTelegram(host.tabs(), id);
    if (open) host.activateTab(open.id);
    return open ?? null;
  }
  /** its tab, or its file when it has one on this computer */
  async function openHere(id: string): Promise<Tab | null> {
    const open = showOpen(id);
    if (open) return open;
    const file = knownFile(id);
    return file && !file.draft && (await api.stat(file.path)).exists ? openPath(file.path) : null;
  }
  async function openKept(id: string): Promise<Tab | null> {
    const here = await openHere(id);
    if (here) return here;
    const file = knownFile(id);
    const text = file?.kept ? await readFromTelegram(id) : null;
    return file && text && !('error' in text) ? host.openFetched(file, text) : null;
  }

  async function openFromChat(doc: ChatDocument): Promise<void> {
    if (opening.has(doc.id)) return;
    opening.add(doc.id);
    try { await openOrFetch(doc); } finally { opening.delete(doc.id); }
  }
  async function openOrFetch(doc: ChatDocument): Promise<void> {
    if (await openHere(doc.id)) return;
    const busy = knownFile(doc.id)?.kept ? null : toast(tr('telegram.open.fetching'), 'info', { busy: true });
    const text = await readFromTelegram(doc.id);
    busy?.remove();
    if ('error' in text) { tellWhy(doc, text.error); return; }
    // opened another way while it was on its way
    if (!showOpen(doc.id)) await host.openFetched(doc, text);
  }
  function tellWhy(doc: ChatDocument, error: string): void {
    const { sub, actions } = reasonFor(doc, error);
    toast(tr('toast.openFileFailed', { name: nameOnly(doc.name) }), 'err', { sub, actions });
  }
  function reasonFor(doc: ChatDocument, error: string): { sub: string; actions: ToastAction[] } {
    const settings: ToastAction = { label: tr('settings.title'), icon: ICON.settings, run: host.openTelegramSettings };
    const retry = retryAction(() => openFromChat(doc));
    if (!telegramConnected()) return { sub: tr('telegram.open.disconnected'), actions: [settings] };
    if (error === 'token') return { sub: tr('telegram.bad.tokenTitle'), actions: [settings] };
    if (UNREACHABLE.has(error)) return { sub: tr('telegram.offline'), actions: [retry] };
    if (error === 'big') return { sub: tr('telegram.open.big'), actions: [{ label: tr('telegram.step2.open'), icon: SEND_ICON, run: () => api.tgOpenBot() }] };
    if (knownFile(doc.id)?.sent === false) return { sub: tr('telegram.open.otherChat'), actions: [settings] };
    return { sub: tr('telegram.open.failed'), actions: [retry] };
  }
  return { openKept, openFromChat };
}
