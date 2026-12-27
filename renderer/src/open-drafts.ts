// Brings documents back from their drafts.
import type { DocumentHost } from './document-host.js';
import { fingerprint, parseDraftAbout } from './drafts.js';
import { loadMarks } from './fedora.js';
import type { GroupId } from './ids.js';
import type { KeptCopies } from './kept-copy.js';
import type { Opening } from './open-document.js';
import type { OutsideChanges } from './outside-changes.js';
import { tabOfTelegram } from './telegram.js';
import type { Tab } from './types.js';
import { nameOnly } from './ui.js';

const api = window.api;

export interface DraftOpening {
  openDraft(draft: FedoDraft, group?: GroupId | null): Promise<Tab | null>;
  applyDraft(t: Tab, draft: FedoDraft): void;
  /** after documents came back: asks about the files that changed meanwhile, and takes in what was saved elsewhere */
  askChangedOutside(): Promise<void>;
}

type Parts = Pick<Opening, 'openPath'> & Pick<OutsideChanges, 'askMineOrDisk'> & Pick<KeptCopies, 'followCopies'>;

export function createDraftOpening(host: DocumentHost, { openPath, askMineOrDisk, followCopies }: Parts): DraftOpening {
  /** restored documents whose file changed outside Fedo while it was closed */
  const changedOutside = new Set<Tab>();
  /** brings a document back from its draft; null when the draft holds nothing */
  async function openDraft(draft: FedoDraft, group: GroupId | null = null): Promise<Tab | null> {
    const about = parseDraftAbout(draft.about);
    if (about.path && (await api.stat(about.path)).exists) {
      const t = await openPath(about.path, { activate: false, group, changes: false });
      if (t && !t.dirty) { applyDraft(t, draft); return t; }
    }
    if (!draft.content.trim()) { void api.draftDelete(draft.id); return null; }
    const shown = about.telegram ? tabOfTelegram(host.tabs(), about.telegram) : undefined;
    if (shown && (about.clean || !shown.dirty)) { bringDraftInto(shown, draft); return shown; }
    const meta = host.settings().draftMeta?.[draft.id];
    // the file is gone: its text lives on as a new document with the same name
    const t = await host.newTab({ content: draft.content, draftId: draft.id, activate: false, align: meta?.align ?? about.align, title: meta?.title || about.title || (about.path ? nameOnly(about.path) : null), group });
    if (about.telegram) host.linkToTelegram(t, about.telegram, !!about.fetched, !!about.light, about.base);
    if (!about.clean) { t.baseline = ''; t.dirty = true; host.renderTabs(); }
    if (about.path) host.scheduleDraft(t);
    host.saveTabMeta(t);
    void loadMarks(t);
    return t;
  }
  /** the same for a document in Telegram alone that is open already */
  function bringDraftInto(t: Tab, draft: FedoDraft): void {
    const { clean, base } = parseDraftAbout(draft.about);
    if (clean) { if (draft.id !== t.draftId) void api.draftDelete(draft.id); return; }
    if (draft.id !== t.draftId) host.dropDraft(t);
    t.draftId = draft.id;
    t.keptVersion = base;
    host.setContent(t, draft.content);
  }
  /** puts the changes kept in a draft into the tab of the file they belong to */
  function applyDraft(t: Tab, draft: FedoDraft): void {
    host.setContent(t, draft.content);
    if (!t.dirty) { void api.draftDelete(draft.id); return; }
    t.draftId = draft.id;
    if (fingerprint(t.diskContent) !== parseDraftAbout(draft.about).base) { clearTimeout(t.saveTimer); changedOutside.add(t); }
  }
  async function askChangedOutside(): Promise<void> {
    for (const t of changedOutside) {
      if (host.tabs().includes(t) && t.dirty) { host.activateTab(t.id); await askMineOrDisk(t); }
    }
    changedOutside.clear();
    await followCopies();
  }
  return { openDraft, applyDraft, askChangedOutside };
}
