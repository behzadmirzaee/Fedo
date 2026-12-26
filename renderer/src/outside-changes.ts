// Files that another program changes while they are open here.
import type { DocumentHost } from './document-host.js';
import { samePath } from './file-names.js';
import { t as tr } from './i18n.js';
import { askMineOrNew } from './questions.js';
import { toast } from './toast.js';
import type { Tab } from './types.js';
import { ICON, basename } from './ui.js';

const api = window.api;

/** documents whose file is being written by Fedo right now */
export const beingWritten = new WeakSet<Tab>();
/** Whether the file has another text than when Fedo last read or wrote it. That text becomes the tab's `diskContent`. */
async function changedOnDisk(t: Tab): Promise<boolean> {
  const st = await api.stat(t.path);
  if (!st.exists || st.mtime === t.mtime) return false;
  const file = await api.readFile(t.path).catch(() => null); // unreadable: saving will say so
  if (!file) return false;
  t.mtime = file.mtime;
  if (file.content === t.diskContent) return false;
  t.diskContent = file.content;
  return true;
}

export interface OutsideChanges {
  onExternalChange(path: string): Promise<void>;
  tookFromDisk(t: Tab): Promise<boolean>;
  askMineOrDisk(t: Tab): Promise<boolean>;
}

export function createOutsideChanges(host: Pick<DocumentHost, 'tabs' | 'setContent'>): OutsideChanges {
  async function onExternalChange(p: string): Promise<void> {
    // a file that is being saved right now changes because of us
    for (const t of host.tabs().filter((x) => samePath(x.path, p) && !beingWritten.has(x))) await tookFromDisk(t);
  }
  /** when the file was changed by another program: true if the document now shows that text */
  async function tookFromDisk(t: Tab): Promise<boolean> {
    if (!await changedOnDisk(t)) return false;
    if (t.dirty) return askMineOrDisk(t);
    if (t.md !== t.lastSnap) await api.historyAdd(t.path, t.md, 'auto');
    host.setContent(t, t.diskContent, { asSaved: true });
    await api.historyAdd(t.path, t.md, 'external');
    t.lastSnap = t.md;
    toast(tr('toast.externalUpdated', { name: basename(t.path) }), 'info', { icon: ICON.refresh });
    return true;
  }
  /** one question at a time for each document */
  const beingAsked = new WeakMap<Tab, Promise<boolean>>();
  /** the file changed outside Fedo while the document has unsaved changes: which of the two stays? true: the one on the disk */
  function askMineOrDisk(t: Tab): Promise<boolean> {
    const asked = beingAsked.get(t);
    if (asked) return asked;
    const answer = pickMineOrDisk(t).finally(() => beingAsked.delete(t));
    beingAsked.set(t, answer);
    return answer;
  }
  async function pickMineOrDisk(t: Tab): Promise<boolean> {
    const loadDisk = await askMineOrNew(basename(t.path), t.mtime);
    // the one that goes stays among the versions
    await api.historyAdd(t.path, loadDisk ? t.md : t.diskContent, loadDisk ? 'auto' : 'external').catch(() => {});
    if (!loadDisk) return false;
    host.setContent(t, t.diskContent, { asSaved: true });
    return true;
  }
  return { onExternalChange, tookFromDisk, askMineOrDisk };
}
