// Documents whose tab was closed: keeping their unsaved text, and bringing them back.
import { parseClosedTab } from './closed-tabs.js';
import type { ClosedTab } from './closed-tabs.js';
import type { DocumentHost } from './document-host.js';
import { textOf } from './document-text.js';
import { draftAbout, parseDraftAbout } from './drafts.js';
import { loadMarks } from './fedora.js';
import { samePath } from './file-names.js';
import { t as tr } from './i18n.js';
import type { DraftId } from './ids.js';
import type { Opening } from './open-document.js';
import type { DraftOpening } from './open-drafts.js';
import { fileNameOf } from './save-document.js';
import { backNote, hasSavedText, shelvedDocs } from './shelf.js';
import type { Shelved } from './shelf.js';
import { tabOfTelegram, telegramState } from './telegram.js';
import { readFromTelegram } from './telegram-open.js';
import { toast, undoAction } from './toast.js';
import type { Tab } from './types.js';
import { ICON, basename, fa, nameOnly } from './ui.js';

const api = window.api;

export interface ClosedDocuments {
  /** keeps the unsaved text of a tab that closes; false when that failed */
  shelve(t: Tab): Promise<boolean>;
  announceShelved(list: Tab[]): void;
  unshelve(id: DraftId): Promise<Tab | null>;
  bringChangesBack(t: Tab): Promise<void>;
  /** forgets the unsaved text of a closed document, with a way back */
  dropShelved(doc: Shelved): Promise<void>;
  /** what Ctrl+Shift+T needs to bring the tab back; `kept`: its unsaved text was shelved */
  closedTabOf(t: Tab, kept: boolean): ClosedTab;
  reopenTab(raw: unknown): Promise<void>;
}

export function createClosedDocuments(host: DocumentHost, { openPath, openDraft, applyDraft, askChangedOutside }: Pick<Opening, 'openPath'> & DraftOpening): ClosedDocuments {
  async function shelve(t: Tab): Promise<boolean> {
    try {
      await host.writeDraft(t);
      await api.draftSave(t.draftId, textOf(t), { ...draftAbout(t), closed: Date.now(), name: nameOnly(fileNameOf(t)), title: t.title ?? undefined, align: t.align ?? undefined });
      return true;
    } catch { return false; }
  }
  let closedToast: HTMLElement | null = null;
  function announceShelved(list: Tab[]): void {
    const [first] = list;
    if (!first) return;
    const days = fa(30);
    const ids = list.map((t) => t.draftId);
    const text = list.length > 1 ? tr('toast.closedMany', { n: fa(list.length) }) : tr('toast.closed', { name: first.path ? basename(first.path) : nameOnly(fileNameOf(first)) });
    const sub = tr(list.length > 1 ? 'toast.keptMany' : hasSavedText(first) ? 'toast.keptChanges' : 'toast.keptRecent', { days });
    const bringBack = async (): Promise<void> => { for (const id of ids) await unshelve(id); };
    closedToast = toast(text, 'neutral', { sub, icon: ICON.history, actions: [undoAction(bringBack, ['Ctrl', 'Shift', 'T'])] });
  }
  /** brings a closed document back into a tab */
  async function unshelve(id: DraftId): Promise<Tab | null> {
    const draft = await api.draftRead(id);
    void api.forgetClosed([id]);
    if (!draft || !parseDraftAbout(draft.about).closed) { // brought back another way meanwhile, or dropped
      const back = host.tabs().find((t) => t.draftId === id);
      if (back) host.activateTab(back.id); else toast(tr('toast.unsavedGone'), 'info');
      void host.renderRecent();
      return back ?? null;
    }
    const cur = host.active();
    const blank = cur && !cur.path && !cur.md.trim() ? cur : null;
    const t = await openDraft(draft);
    if (!t) return null;
    closedToast?.remove();
    await host.writeDraft(t); // it is open again, so no longer among the closed ones
    host.activateTab(t.id);
    if (blank && blank !== t) await host.closeTab(blank);
    void host.renderRecent();
    void askChangedOutside();
    return t;
  }
  /** a file is opened whose tab was closed with unsaved changes: they come back with it */
  async function bringChangesBack(t: Tab): Promise<void> {
    const left = (await shelvedDocs()).find((x) => samePath(x.path, t.path));
    const draft = left ? await api.draftRead(left.id) : null;
    if (!draft || t.dirty) return;
    applyDraft(t, draft);
    if (!t.dirty) return;
    await host.writeDraft(t);
    t.pane.prepend(backNote(() => { void backToFile(t); }));
    closedToast?.remove();
    void host.renderRecent();
    void askChangedOutside();
  }
  async function backToFile(t: Tab): Promise<void> {
    await api.historyAdd(t.path, t.md, 'auto');
    host.setContent(t, t.diskContent, { asSaved: true });
    host.dropDraft(t);
  }
  async function dropShelved(doc: Shelved): Promise<void> {
    const draft = await api.draftRead(doc.id);
    await api.draftDelete(doc.id);
    void host.renderRecent();
    if (!draft) return;
    toast(tr(hasSavedText(doc) ? 'toast.changesDropped' : 'toast.docDropped', { name: doc.name }), 'neutral', { icon: ICON.trash, actions: [undoAction(async () => {
      await api.draftSave(doc.id, draft.content, draft.about);
      void host.renderRecent();
    })] });
  }
  function closedTabOf(t: Tab, kept: boolean): ClosedTab {
    const g = t.groupId ? host.groups().get(t.groupId) : null;
    return {
      draft: kept ? t.draftId : null, path: t.path, content: t.path ? null : t.md, title: t.title, index: host.tabs().indexOf(t),
      mode: t.mode, align: t.align, group: g ? { id: g.id, name: g.name, color: g.color } : null,
      telegramId: t.telegramId, fromTelegram: !!t.fromTelegram, lightImages: !!t.lightImages,
    };
  }
  async function openClosedTab(c: ClosedTab): Promise<Tab | null> {
    if (c.draft) return unshelve(c.draft);
    if (c.path) return openPath(c.path);
    const kept = c.telegramId && c.fromTelegram ? await openKept(c.telegramId) : null;
    if (kept) return kept;
    const t = await host.newTab({ content: c.content ?? '', title: c.title ?? null });
    if (c.telegramId) host.linkToTelegram(t, c.telegramId, !!c.fromTelegram, !!c.lightImages);
    if (!c.fromTelegram) t.baseline = '';
    host.contentChanged(t, t.md);
    void loadMarks(t);
    return t;
  }
  /** The document as it was saved last, whichever tab or window did that; null when Fedo has no copy of it. */
  async function openKept(id: string): Promise<Tab | null> {
    const open = tabOfTelegram(host.tabs(), id);
    if (open) { host.activateTab(open.id); return open; }
    const file = telegramState().files.find((x) => x.id === id);
    if (!file) return null;
    if (!file.draft && (await api.stat(file.path)).exists) return openPath(file.path);
    const text = file.kept ? await readFromTelegram(id) : null;
    return text && !('error' in text) ? host.openFetched(file, text) : null;
  }
  /** a closed tab comes back where it was: its place, its group and its view */
  async function reopenTab(raw: unknown): Promise<void> {
    const c = parseClosedTab(raw);
    if (!c) return;
    const open = new Set(host.tabs());
    const t = await openClosedTab(c);
    if (!t || open.has(t)) return;
    host.placeTab(t, c.index);
    if (c.group) {
      if (!host.groups().has(c.group.id)) host.groups().set(c.group.id, { ...c.group, collapsed: false });
      t.groupId = c.group.id;
    }
    if (c.align) { t.align = c.align; host.applyTabDir(t); }
    if (c.mode === 'source') host.setMode(t, 'source');
    host.normalizeGroups(); host.renderTabs(); host.saveSessionSoon();
  }
  return { shelve, announceShelved, unshelve, bringChangesBack, dropShelved, closedTabOf, reopenTab };
}
