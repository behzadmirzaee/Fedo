// Keeps the unsaved text of open documents beside the app's own files, so nothing typed is lost.
import type { DocumentHost } from './document-host.js';
import { textOf } from './document-text.js';
import { draftAbout, needsDraft, parseDraftAbout } from './drafts.js';
import { suggestedName } from './file-names.js';
import { newDraftId } from './ids.js';
import type { DraftId } from './ids.js';
import { savedInTelegram } from './telegram-state.js';
import { reportDraft, telegramState } from './telegram.js';
import type { Tab } from './types.js';
import { basename } from './ui.js';

const api = window.api;

/** the drafts of documents that were still open */
export const openDrafts = async (): Promise<FedoDraft[]> => (await api.draftList()).filter((draft) => !parseDraftAbout(draft.about).closed);
/** whether closing the tab now would lose something */
export const holdsUnsaved = (t: Tab): boolean => t.dirty && needsDraft(t, textOf(t));
/** whether the draft has a text that is nowhere else: no file, copy or message holds it */
export const onlyInDraft = (t: Tab): boolean => needsDraft(t, textOf(t)) && (t.dirty || !savedInTelegram(telegramState(), t));
/** the same for a draft on the disk */
export function isOnlyCopy(draft: FedoDraft): boolean {
  const { clean, telegram, fetched } = parseDraftAbout(draft.about);
  return !clean || !savedInTelegram(telegramState(), { telegramId: telegram, fromTelegram: fetched });
}

export interface Drafts {
  writeDraft(t: Tab): Promise<void>;
  scheduleDraft(t: Tab): void;
  dropDraft(t: Tab): void;
  saveTabMeta(t: Tab): void;
  dropTabMeta(id: DraftId | null): void;
  forgetMissingDraftMeta(drafts: FedoDraft[]): void;
}

export function createDrafts(host: Pick<DocumentHost, 'settings' | 'persistSettings' | 'saveSessionSoon' | 'setLocked'>): Drafts {
  /** title and direction of an unsaved document live next to its draft, so they come back after a restart */
  function saveTabMeta(t: Tab): void {
    if (t.path || !t.draftId) return;
    const meta = { ...(host.settings().draftMeta || {}) };
    if (t.title || t.align) meta[t.draftId] = { title: t.title || null, align: t.align || null };
    else delete meta[t.draftId];
    host.settings().draftMeta = meta; host.persistSettings();
  }
  function dropTabMeta(id: DraftId | null): void {
    if (!id || !host.settings().draftMeta || !host.settings().draftMeta[id]) return;
    const meta = { ...host.settings().draftMeta };
    delete meta[id];
    host.settings().draftMeta = meta; host.persistSettings();
  }
  function scheduleDraft(t: Tab): void {
    clearTimeout(t.draftTimer);
    t.draftTimer = setTimeout(() => { writeDraft(t).catch(() => {}); }, 800);
  }
  /** keep the unsaved text of a document beside the app's own files, or drop what was kept when nothing is unsaved */
  async function writeDraft(t: Tab): Promise<void> {
    clearTimeout(t.draftTimer);
    const text = textOf(t);
    if (needsDraft(t, text)) {
      if (!t.draftId) { t.draftId = newDraftId(); host.saveSessionSoon(); }
      await api.draftSave(t.draftId, text, draftAbout(t));
      if (t.path) return;
      const known = t.telegramId;
      await reportDraft(t, basename(suggestedName(t))).catch(() => {}); // the draft is safe on disk whatever happens here
      if (t.telegramId === known) return;
      if (t.locked) host.setLocked(t, true, true); // from now on it has an id to remember safe mode by
      if (t.draftId) await api.draftSave(t.draftId, text, draftAbout(t));
    } else if (t.draftId) {
      await api.draftDelete(t.draftId);
      if (t.path) t.draftId = null;
    }
  }
  function dropDraft(t: Tab): void {
    clearTimeout(t.draftTimer);
    if (t.draftId) { api.draftDelete(t.draftId); dropTabMeta(t.draftId); }
    t.draftId = null;
  }
  /** forget titles and directions of drafts that no longer exist */
  function forgetMissingDraftMeta(drafts: FedoDraft[]): void {
    if (!host.settings().draftMeta) return;
    const keep = new Set<string>(drafts.map((d) => d.id));
    const meta = Object.fromEntries(Object.entries(host.settings().draftMeta).filter(([id]) => keep.has(id)));
    if (Object.keys(meta).length !== Object.keys(host.settings().draftMeta).length) { host.settings().draftMeta = meta; host.persistSettings(); }
  }
  return { writeDraft, scheduleDraft, dropDraft, saveTabMeta, dropTabMeta, forgetMissingDraftMeta };
}
