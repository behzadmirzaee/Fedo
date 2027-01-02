// The page's side of «Save to Telegram»: keeps the last state main sent and passes the person's choices on.
import { whileOnPage } from './dom.js';
import { t as tr } from './i18n.js';
import { toast } from './toast.js';
import { ICON, dirname } from './ui.js';
import { TELEGRAM_OFF, fileOf, isConnected, isSynced, keptFiles, parseTelegramState, syncMarkOf } from './telegram-state.js';
import type { SyncMark, TelegramState } from './telegram-state.js';
import type { Tab } from './types.js';

/** Telegram's paper plane, as an outline and filled in */
export const SEND_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20.14 5.2C19.88 4.99 19.5 4.88 18.87 5.09L4.51 10.6C4.21 10.71 3.87 10.79 3.64 11.04C3.36 11.37 3.52 11.95 3.92 12.1C4.92 12.48 5.94 12.78 6.94 13.16C7.52 13.36 8.01 13.24 8.48 13.01C11.07 11.75 13.71 10.34 16.16 8.82C14.55 10.43 12.86 11.97 11.24 13.57C10.48 14.29 10.46 14.73 11.34 15.38C12.87 16.48 14.39 17.59 15.92 18.69C16.49 19.09 17.26 19.24 17.72 18.53C17.87 18.3 17.88 18.02 17.95 17.77C18.78 14.04 19.58 10.31 20.41 6.59C20.53 6.09 20.61 5.55 20.14 5.2Z"/></svg>';
export const PLANE_ICON = '<svg class="telegram-plane" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" stroke="none" fill-rule="evenodd" d="M12.56 16.77L10.25 18.91C9.97 19.18 9.51 18.96 9.54 18.57C9.61 17.49 9.72 15.83 9.8 14.91C9.81 14.77 9.93 14.61 10.05 14.5C12.74 12.06 15.43 9.63 18.13 7.19C18.23 7.1 18.35 6.88 18.29 6.76C18.22 6.63 17.89 6.67 17.76 6.76C14.33 8.91 10.91 11.07 7.49 13.23C7.28 13.36 7.02 13.39 6.79 13.32C5.38 12.86 3.96 12.44 2.55 11.99C2.22 11.89 1.84 11.78 1.8 11.38C1.76 10.96 2.12 10.76 2.45 10.63C3.76 10.1 5.08 9.59 6.41 9.08C11.16 7.25 15.91 5.42 20.66 3.59C20.82 3.53 21.03 3.49 21.2 3.46C21.7 3.36 22.14 3.61 22.19 4.11C22.23 4.48 22.17 4.89 22.09 5.26C21.1 9.97 20.1 14.67 19.09 19.38C18.82 20.65 18.17 20.9 17.12 20.12C15.76 19.12 12.56 16.77 12.56 16.77Z"/></svg>';
export const ALERT_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9.25"/><path d="M12 7.5V13M12 16.5h.01"/></svg>';
export const CLOUD_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7.2 18.5A4.7 4.7 0 0 1 6.6 9.14A5.8 5.8 0 0 1 17.7 10.1A4.25 4.25 0 0 1 17.3 18.5"/><path d="M12 11.5v8M9.2 17l2.8 2.8l2.8-2.8"/></svg>';

/** «off»: the document is not synced with Telegram */
export type BadgeKind = SyncMark | 'off';
export const markIcon = (kind: BadgeKind): string => (kind === 'off' ? SEND_ICON : PLANE_ICON);

const api = window.api;
let state: TelegramState = TELEGRAM_OFF;
const listeners = new Set<() => void>();

export const telegramState = (): TelegramState => state;
export const telegramConnected = (): boolean => isConnected(state);
/** whether «Open from Telegram» has something to offer */
export const telegramOpenable = (): boolean => isConnected(state) || keptFiles(state).length > 0;

export function onTelegramChange(run: () => void): void {
  listeners.add(run);
}
/** runs `paint` on every change until `node`, once shown, has left the page */
export const whileShown = (node: HTMLElement, paint: () => void): void => whileOnPage(listeners, node, paint);

function receive(raw: unknown): void {
  state = parseTelegramState(raw);
  for (const run of [...listeners]) run();
}

let keepDraft: (tab: Tab) => Promise<void> = () => Promise.resolve();

/**
 * @param openSettings opens the extension's settings
 * @param writeDraft writes a document's draft now and reports it with `reportDraft`
 * @returns once the first state is here
 */
export function startTelegram(openSettings: () => void, writeDraft: (tab: Tab) => Promise<void>): Promise<void> {
  keepDraft = writeDraft;
  api.onTgState(receive);
  api.onTgNotice(({ kind, name }) => {
    if (kind === 'paired') toast(tr('telegram.toast.paired'), 'ok');
    else if (kind === 'big') toast(tr('telegram.toast.big', { name: name ?? '' }), 'warn', { sub: tr('telegram.toast.bigHint'), ms: 6000 });
    else toast(tr('telegram.toast.stopped'), 'err', { sub: tr(kind === 'blocked' ? 'telegram.toast.blocked' : 'telegram.toast.token'), actions: [{ label: tr('settings.title'), icon: ICON.settings, run: openSettings }] });
  });
  window.addEventListener('online', () => { if (state.offline) void api.tgSendNow(); });
  return api.tgState().then(receive).catch(() => {});
}

export const setTelegramEnabled = async (on: boolean): Promise<void> => { receive(await api.tgEnable(on)); };
export const setTelegramScope = async (scope: TelegramState['scope']): Promise<void> => { receive(await api.tgScope(scope)); };

// ---------- one document ----------
export const tabSynced = (tab: Tab): boolean => (isSynced(state, tab));

export async function setTabSync(tab: Tab, on: boolean): Promise<void> {
  const path = tab.path ?? fileOf(state, tab)?.path;
  if (path !== undefined) { receive(await api.tgFile(path, on)); return; }
  tab.syncOnSave = on;
  if (!on) return;
  await keepDraft(tab);
  if (tab.telegramId === undefined) toast(tr('telegram.toast.whenWritten'), 'info', { sub: tr('telegram.toast.whenWrittenHint'), icon: SEND_ICON });
}

/** sends a document Telegram already follows once more, into the same message */
export async function resend(id: string): Promise<void> { receive(await api.tgResend(id)); }

/** the draft of a document without a file was written: once switched on, Telegram follows the draft */
export async function reportDraft(tab: Tab, name: string): Promise<void> {
  if (!telegramConnected() || tab.path || !tab.draftId || tab.fromTelegram) return;
  if (tab.telegramId === undefined ? !tab.syncOnSave : !tabSynced(tab)) return;
  const answer = await api.tgDraft(tab.draftId, name, tab.telegramId);
  if (!tab.path) tab.telegramId = answer.id;
  receive(answer.state);
}

/** whether saving the document means updating its message: Telegram holds it, and it has no file on this computer */
export const livesInTelegram = (tab: Tab): boolean => tab.path === null && !!tab.fromTelegram && telegramConnected() && tabSynced(tab);

/** the person put it there without a file here, so there is nothing to remind them of */
export const keptInTelegram = (tab: Tab): boolean => !!fileOf(state, tab)?.kept;

/** the tab that shows this document of the person's chat */
export const tabOfTelegram = (tabs: readonly Tab[], id: string): Tab | undefined => tabs.find((tab) => tab.telegramId === id);

/** the version of Fedo's copy of a document saved in Telegram alone: null when not known, undefined when there is no copy */
export function copyVersion(tab: Tab): string | null | undefined {
  const file = tab.path === null && tab.fromTelegram ? fileOf(state, tab) : undefined;
  return file?.kept ? file.version : undefined;
}

/**
 * Hands the document's text to main, which keeps a copy of its own and sends it.
 * @returns false when nothing was written: another tab or window saved a text this one has not seen
 * @param soon part of a run of automatic saves: they may be gathered into one upload
 */
export async function keepInTelegram(tab: Tab, name: string, content: string, soon: boolean): Promise<boolean> {
  const answer = await api.tgKeep(name, content, tab.telegramId, soon, tab.keptVersion);
  if ('changed' in answer) return false;
  tab.telegramId = answer.id;
  tab.fromTelegram = true;
  tab.keptVersion = answer.version;
  delete tab.syncOnSave;
  receive(answer.state);
  return true;
}
/** where the document stands once it is no longer on its way */
export function whenSettled(tab: Tab): Promise<SyncMark | null> {
  return new Promise((resolve) => {
    const look = (): void => {
      const mark = syncMarkOf(state, tab);
      if (mark === 'sending') return;
      listeners.delete(look);
      resolve(mark);
    };
    listeners.add(look);
    look();
  });
}

/** the folder a document opened from Telegram used to live in */
export function formerFolder(tab: Tab): string | null {
  const file = tab.path === null ? fileOf(state, tab) : undefined;
  return !file || file.draft ? null : dirname(file.path);
}

/**
 * After a document was written to disk.
 * @param oldPath where it lived before
 * @param wanted whether it goes to Telegram too, when the save window asked
 */
export async function reportSaved(tab: Tab, oldPath: string | null, wanted?: boolean): Promise<void> {
  if (!tab.path) return;
  await followFile(tab, tab.path, oldPath, wanted);
  if (wanted === undefined) return;
  receive(await api.tgState());
  if (wanted !== tabSynced(tab)) receive(await api.tgFile(tab.path, wanted));
}
async function followFile(tab: Tab, path: string, oldPath: string | null, wanted: boolean | undefined): Promise<void> {
  if (tab.telegramId !== undefined) {
    const id = tab.telegramId;
    delete tab.telegramId;
    delete tab.fromTelegram;
    delete tab.lightImages;
    delete tab.keptVersion;
    delete tab.syncOnSave;
    await api.tgAdopt(id, path);
    return;
  }
  if (!state.enabled) return;
  const choice = wanted ?? tab.syncOnSave;
  if (!oldPath && choice != null) {
    delete tab.syncOnSave;
    // what every document does anyway is no choice of its own: it goes on following the setting
    if (choice === (state.scope === 'all')) await api.tgSaved(path); else receive(await api.tgFile(path, choice));
    return;
  }
  if (oldPath && oldPath !== path) await api.tgCopied(oldPath, path);
  await api.tgSaved(path);
}
