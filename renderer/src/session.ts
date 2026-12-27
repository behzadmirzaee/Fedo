// The session: which documents each window had open, and bringing them back at the next start.
import type { DocumentHost } from './document-host.js';
import { samePath } from './file-names.js';
import { t as tr } from './i18n.js';
import type { TabId } from './ids.js';
import { isOnlyCopy } from './keep-drafts.js';
import type { Opening } from './open-document.js';
import type { DraftOpening } from './open-drafts.js';
import { toast } from './toast.js';
import type { SessionWindow, Tab } from './types.js';
import { fa } from './ui.js';

const api = window.api;
/** Ctrl+Shift+T may still need the draft of a saved document that closed with its window */
const LEFT_DRAFT_KEPT = 30 * 24 * 60 * 60 * 1000;

/** a document that cannot be shown stays in its draft, and the ones after it still open */
const notRestored = (e: unknown): null => { console.error(e); return null; };

export interface Session {
  sessionState(): SessionWindow;
  saveSession(): Promise<unknown>;
  saveSessionSoon(): void;
  restoreWindow(entry: SessionWindow, drafts: FedoDraft[], claimed: Set<string> | null): Promise<void>;
  /** the tabs of the last session are still being opened */
  isRestoring(): boolean;
}

export function createSession(host: DocumentHost, { openPath, openDraft }: Pick<Opening, 'openPath'> & Pick<DraftOpening, 'openDraft'>): Session {
  let sessionT = 0;
  let restoring = false;
  function saveSessionSoon(): void { clearTimeout(sessionT); sessionT = window.setTimeout(saveSession, 800); }
  /**
   * Every window keeps its own part of the session (the main process adds its place and size):
   * saved files by path, unsaved documents by their draft, each with its group.
   */
  function sessionState(): SessionWindow {
    const split = host.split();
    const list = host.tabs().filter((t) => t.path || t.draftId).map((t) => ({
      ...(t.path ? { path: t.path } : null), ...(t.draftId ? { draft: t.draftId } : null), mode: t.mode, group: t.groupId || null, align: t.align || null,
    }));
    const used = new Set(list.map((x) => x.group).filter(Boolean));
    const a = host.active();
    const keyOf = (id: TabId): string | null => { const x = host.tabs().find((t) => t.id === id); return x ? x.path || x.draftId || null : null; };
    const sp = split && split.b != null && keyOf(split.a) && keyOf(split.b) ? { a: keyOf(split.a), b: keyOf(split.b), ratio: split.ratio, vert: !!split.vert, sync: !!split.sync } : null;
    return {
      tabs: list, active: a ? a.path || a.draftId || null : null, split: sp,
      groups: [...host.groups().values()].filter((g) => used.has(g.id)),
    };
  }
  function saveSession(): Promise<unknown> {
    return restoring ? Promise.resolve() : api.setSession(sessionState());
  }
  /**
   * Bring back this window's tabs from the last session. `drafts` are the unsaved documents on disk;
   * the main window also takes those no window claims (left by a crash).
   */
  async function restoreWindow(entry: SessionWindow, drafts: FedoDraft[], claimed: Set<string> | null): Promise<void> {
    restoring = true;
    const byId = new Map(drafts.map((d) => [d.id, d]));
    const used = new Set();
    let restoredDrafts = 0;
    try {
      for (const g of entry.groups || []) host.groups().set(g.id, { ...g });
      for (const st of entry.tabs || []) {
        const draft = st.draft && !used.has(st.draft) ? byId.get(st.draft) : null;
        if (draft) used.add(draft.id);
        let t = draft ? await openDraft(draft, st.group).catch(notRestored) : null;
        if (t?.dirty) restoredDrafts++;
        if (!t && st.path && (await api.stat(st.path)).exists) t = await openPath(st.path, { activate: false, group: st.group });
        if (!t) continue;
        if (st.mode === 'source') host.setMode(t, 'source');
        if (st.align) { t.align = st.align; host.applyTabDir(t); }
      }
      // unsaved documents nobody claims (e.g. after a crash) come back in the main window, as before
      if (claimed) {
        for (const d of drafts) {
          if (used.has(d.id) || claimed.has(d.id)) continue;
          if (!isOnlyCopy(d)) {
            if (Date.now() - d.mtime > LEFT_DRAFT_KEPT) void api.draftDelete(d.id);
            continue;
          }
          const t = await openDraft(d).catch(notRestored);
          if (t?.dirty) restoredDrafts++;
        }
      }
    } finally {
      restoring = false;
    }
    if (entry.split) {
      const find = (k: string): Tab | undefined => host.tabs().find((t) => samePath(t.path, k) || t.draftId === k);
      const a = find(entry.split.a), b = find(entry.split.b);
      if (a && b && a !== b) host.setSplit({ a: a.id, b: b.id, ratio: Math.min(0.8, Math.max(0.2, Number(entry.split.ratio) || 0.5)), vert: !!entry.split.vert, sync: !!entry.split.sync });
    }
    host.renderTabs();
    const a = host.tabs().find((t) => (entry.active && (samePath(t.path, entry.active) || t.draftId === entry.active)));
    if (a) host.activateTab(a.id);
    if (restoredDrafts) toast(tr('toast.draftsRestored', { n: fa(restoredDrafts) }), 'ok');
    saveSession();
  }
  return { sessionState, saveSession, saveSessionSoon, restoreWindow, isRestoring: () => restoring };
}
