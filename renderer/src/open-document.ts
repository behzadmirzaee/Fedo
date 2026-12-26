// Opening files into tabs.
import type { DocumentHost } from './document-host.js';
import { reasonOf } from './file-error.js';
import { posKey, samePath } from './file-names.js';
import { t as tr } from './i18n.js';
import type { GroupId } from './ids.js';
import { telegramConnected } from './telegram.js';
import { toast } from './toast.js';
import type { Tab } from './types.js';
import { basename } from './ui.js';

const api = window.api;
const LARGE_FILE_CHARS = 400000;

export interface OpenOptions {
  activate?: boolean;
  group?: GroupId | null;
  /** bring back the unsaved changes its tab was closed with */
  changes?: boolean;
}
export interface Opening {
  /** the document's tab, also when it was open already; null when it could not be opened */
  openPath(path: string, options?: OpenOptions): Promise<Tab | null>;
  openDialog(): Promise<void>;
}

/** a file that is not UTF-8 becomes UTF-8 when it is saved */
function tellEncoding(encoding: string | undefined): void {
  if (encoding === 'damaged') toast(tr('toast.damagedText'), 'warn', { sub: tr('toast.damagedTextHint') });
  else if (encoding && encoding !== 'utf-8') toast(tr('toast.oldEncoding', { name: encoding === 'utf-16' ? 'UTF-16' : 'Windows-1256' }), 'info', { sub: tr('toast.oldEncodingHint') });
}

export function createOpening(host: DocumentHost): Opening {
  async function openPath(p: string, { activate = true, group = null, changes = true }: OpenOptions = {}): Promise<Tab | null> {
    const existing = host.tabs().find((t) => samePath(t.path, p));
    if (existing) { if (activate) host.activateTab(existing.id); return existing; }
    let file: Awaited<ReturnType<typeof api.readFile>>;
    try { file = await api.readFile(p); } catch (e) { toast(tr('toast.openFileFailed', { name: basename(p) }), 'err', { sub: reasonOf(e) }); return null; }
    // building the editor for a very large file keeps the window busy for a few seconds:
    // say so first, and let the notice paint before the work starts
    let loading: HTMLElement | null = null;
    if (file.content.length > LARGE_FILE_CHARS) {
      loading = toast(tr('toast.openingLargeFile', { name: basename(p) }), 'info', { sub: tr('toast.largeFileHint'), busy: true });
      await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
    }
    // reuse a blank untitled tab instead of piling up tabs
    const cur = host.active();
    const reuse = cur && !cur.path && !cur.dirty && !cur.md.trim() ? cur : null;
    let t: Tab;
    try {
      t = await host.newTab({ path: p, content: file.content, mtime: file.mtime, activate, group, index: reuse ? host.tabs().indexOf(reuse) + 1 : undefined });
    } catch (e) {
      console.error(e); // one document the editor cannot show must not take the others with it
      toast(tr('toast.openFileFailed', { name: basename(p) }), 'err', { sub: reasonOf(e) });
      return null;
    } finally {
      if (loading) loading.remove();
    }
    t.diskContent = file.content;
    host.restorePos(t);
    if (host.settings().locked.includes(posKey(p))) host.setLocked(t, true, true);
    if (reuse) await host.closeTab(reuse);
    api.historyAdd(p, t.md, 'open').catch(() => {});
    if (telegramConnected()) api.tgOpened(p).catch(() => {});
    tellEncoding(file.encoding);
    host.addRecent(p);
    if (changes) await host.bringChangesBack(t);
    return t;
  }
  async function openDialog(): Promise<void> {
    const files = await api.openDialog();
    for (const f of files) await openPath(f);
  }
  return { openPath, openDialog };
}
