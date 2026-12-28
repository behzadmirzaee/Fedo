// Saving a document: to its file, to a new one, or in Telegram alone.
import { rememberRooms } from './block-room-memory.js';
import type { DocumentHost } from './document-host.js';
import { carryImages, settlePictures } from './document-pictures.js';
import { currentText, docOf, textOf } from './document-text.js';
import { docKey } from './drafts.js';
import { documentMarkdown, getView } from './editor.js';
import type { ExportTo } from './export-files.js';
import { exportLook } from './export-options.js';
import { markCount, persistMarks } from './fedora.js';
import { reasonOf } from './file-error.js';
import { memoryKey, othersWith, samePath, suggestedName } from './file-names.js';
import { t as tr } from './i18n.js';
import { pictureAddresses, plainAddress } from './local-address.js';
import { beingWritten } from './outside-changes.js';
import type { OutsideChanges } from './outside-changes.js';
import { withNewName } from './safe-mode-memory.js';
import { announceFiles, announceSave } from './save-notes.js';
import type { AskSavePath } from './save-window.js';
import type { KeptCopies } from './kept-copy.js';
import { SEND_ICON, keepInTelegram, livesInTelegram, reportSaved, tabSynced, telegramConnected, telegramState, whenSettled } from './telegram.js';
import { inFormOf } from './text-form.js';
import { retryAction, toast } from './toast.js';
import type { SaveChoice, Tab } from './types.js';
import { basename, dirname, fa } from './ui.js';

const api = window.api;

/** the time between two versions nobody asked for has passed */
export const timeForVersion = (t: Tab, minutes: number): boolean => Date.now() - t.lastSnapTime >= minutes * 60000;
/** autosave runs after every pause: a version each time would push the older ones out within minutes (#132) */
async function addSavedVersion(t: Tab, key: string, content: string, byItself: boolean) {
  await api.historyAdd(key, content, byItself ? 'auto' : 'save');
  t.lastSnap = content;
  t.lastSnapTime = Date.now();
}
/** the last version of a document that is about to close; for one that was never saved, its draft is enough */
export async function addLastVersion(t: Tab): Promise<void> {
  if (!t.path && !(t.fromTelegram && t.md.trim())) return;
  // `lastSnap` starts as the text a tab opened with, and a draft may bring one that never became a version
  if (t.dirty || t.md !== t.lastSnap) await api.historyAdd(docKey(t), t.md, 'auto').catch(() => {});
}
/** the name the document has, or would have, as a file */
export const fileNameOf = (t: Tab): string => basename(suggestedName(t));

interface SavingParts {
  askSavePath: AskSavePath;
  exportTo: ExportTo;
  tookFromDisk: OutsideChanges['tookFromDisk'];
  tookFromCopy: KeptCopies['tookFromCopy'];
}
export interface Saving {
  /** false when the document was not saved */
  save(t?: Tab, as?: boolean, silent?: boolean): Promise<boolean>;
  saveAll(): Promise<boolean>;
  saveToTelegram(t: Tab, how: 'first' | 'quietly' | 'automatically'): Promise<boolean>;
}

export function createSaving(host: DocumentHost, { askSavePath, exportTo, tookFromDisk, tookFromCopy }: SavingParts): Saving {
  async function save(t: Tab | undefined = host.active(), as = false, silent = false): Promise<boolean> {
    if (!t) return false;
    let p = t.path;
    let extras: SaveChoice | null = null;
    if (!p && !as && livesInTelegram(t)) return saveToTelegram(t, silent ? 'automatically' : 'quietly');
    if (!p || as) {
      host.catchUp(t); // the window suggests a name from the text
      const r = await askSavePath(t, as);
      if (!r) return false;
      if (!r.path) {
        if (r.telegram && !t.path) t.title = r.name;
        const kept = !!r.telegram && !t.path && await saveToTelegram(t, 'first');
        announceFiles(await exportTo(t, r.exports, r.memory ?? exportLook(host.settings())));
        return kept;
      }
      p = r.path;
      extras = r;
    }
    const oldPath = t.path;
    const oldKey = docKey(t);
    const oldLock = memoryKey(t);
    // its file takes the place of Fedo's copy, so a text saved in another window comes in first
    if (!oldPath && t.fromTelegram) await tookFromCopy(t);
    host.catchUp(t);
    const docWritten = docOf(t);
    const written = textOf(t);
    // another program's text is never written over without a word, also when the system did not tell of it (#138)
    if (samePath(oldPath, p) && await tookFromDisk(t)) return true;
    // if everything stops while the file is being written, the whole text is still here
    if (samePath(oldPath, p) && t.dirty) await host.writeDraft(t).catch(() => {});
    // opened from Telegram: its pictures get a place beside the file first
    const fromTelegram = !oldPath && t.fromTelegram && t.telegramId ? await api.tgSettle(t.telegramId, p, written).catch(() => written) : written;
    const { content, left: picturesLeft } = await settlePictures(p, fromTelegram);
    const onDisk = inFormOf(t.diskContent, content);
    beingWritten.add(t);
    try {
      const r = await api.writeFile(p, onDisk);
      t.mtime = r.mtime;
      t.diskContent = onDisk;
      if (samePath(oldPath, p)) beingWritten.delete(t);
    } catch (e) {
      beingWritten.delete(t);
      toast(tr('toast.saveFailed'), 'err', { sub: reasonOf(e), actions: [retryAction(() => save(t, as))] });
      return false;
    }
    // a file has one tab: the text of the other one stays in the file's versions (#150)
    if (!samePath(oldPath, p)) for (const other of othersWith(host.tabs(), p, t)) { host.catchUp(other); await host.closeTab(other, { moved: true }); }
    if (oldPath && !samePath(dirname(oldPath), dirname(p))) await carryImages(oldPath, p, content);
    if (oldPath && !samePath(oldPath, p)) { await api.historyMove(oldPath, p).catch(() => {}); api.aiMarksMove(oldPath, p, true).catch(() => {}); api.unwatch(oldPath); }
    if (!oldPath) { await api.historyMove(oldKey, p).catch(() => {}); api.aiMarksSave(oldKey, []).catch(() => {}); }
    if (!samePath(oldPath, p)) api.watch(p);
    t.path = p;
    if (!samePath(oldPath, p)) carryLock(t, oldPath ? null : oldLock);
    beingWritten.delete(t); // under a new name it had the old path until now
    t.baseline = content;
    // typed while the file was being written: that text is not in it
    const typedMeanwhile = docOf(t) !== docWritten;
    t.md = typedMeanwhile ? currentText(t) : content;
    t.dirty = t.md !== t.baseline;
    if (t.dirty) host.scheduleDraft(t); else host.dropDraft(t);
    t.pane.querySelector(':scope > .doc-note')?.remove();
    if (content !== written && !typedMeanwhile) movePictures(t, written, content);
    if (picturesLeft && picturesLeft !== t.picturesLeft) toast(tr('save.imagesNotCarried', { n: fa(picturesLeft) }), 'warn', { sub: tr('save.imagesNotCarriedHint') });
    t.picturesLeft = picturesLeft;
    await reportSaved(t, oldPath, extras?.telegram).catch(() => {}); // the document is safe on disk whatever happens here
    t.aiNames = null;
    if (!oldPath && markCount(t)) persistMarks(t);
    if (!silent || !oldPath || timeForVersion(t, host.settings().snapshotMinutes)) await addSavedVersion(t, p, content, silent);
    host.addRecent(t, oldPath ? undefined : oldKey);
    host.renderTabs();
    host.updateTitle();
    host.updateStatus(silent ? tr('settings.files.autosave') : tr('toast.saved'), silent);
    if (t === host.active()) host.refreshHistory();
    host.saveSession();
    if (extras) {
      const files = [];
      for (const c of extras.copies || []) { try { await api.writeFile(c, onDisk); files.push(c); } catch (e) { toast(tr('toast.createFileFailed', { name: basename(c) }), 'err', { sub: reasonOf(e) }); } }
      files.push(...await exportTo(t, extras.exports || [], extras.memory ?? exportLook(host.settings())));
      announceSave(p, files, (extras.copies || []).length + (extras.exports || []).length - files.length, telegramConnected() && tabSynced(t));
    }
    return true;
  }
  /**
   * Saves a document that has no file: Fedo keeps a copy of its own and Telegram gets it.
   * @param how the first time says so in a toast; after that the status bar is enough, as for files
   */
  function saveToTelegram(t: Tab, how: 'first' | 'quietly' | 'automatically'): Promise<boolean> {
    // one after the other: a second save must know the version the first one made
    const run = (t.keeping ?? Promise.resolve()).then(() => keepAndSend(t, how));
    t.keeping = run.then(() => {}, () => {});
    return run;
  }
  async function keepAndSend(t: Tab, how: 'first' | 'quietly' | 'automatically'): Promise<boolean> {
    if (how === 'automatically' && !t.dirty) return true;
    host.catchUp(t);
    const content = textOf(t);
    const oldKey = docKey(t);
    const oldLock = memoryKey(t);
    if (!content.trim()) { toast(tr('telegram.toast.whenWritten'), 'info', { sub: tr('telegram.toast.whenWrittenHint'), icon: SEND_ICON }); return false; }
    const seen = t.keptVersion;
    beingWritten.add(t);
    try {
      if (!await keepInTelegram(t, fileNameOf(t), content, how === 'automatically')) {
        if (await tookFromCopy(t)) return true;
        if (t.keptVersion === seen) throw new Error(tr('dialog.external.titleWindow', { name: fileNameOf(t) }));
        return await keepAndSend(t, how);
      }
    } catch (e) {
      toast(tr('toast.saveFailed'), 'err', { sub: reasonOf(e), actions: [retryAction(() => save(t))] });
      return false;
    } finally {
      beingWritten.delete(t);
    }
    t.baseline = content;
    t.dirty = textOf(t) !== content;
    t.pane.querySelector(':scope > .doc-note')?.remove();
    if (memoryKey(t) !== oldLock) carryLock(t, oldLock);
    const key = docKey(t);
    if (key !== oldKey) { await api.historyMove(oldKey, key).catch(() => {}); api.aiMarksSave(oldKey, []).catch(() => {}); persistMarks(t); }
    if (how !== 'automatically' || key !== oldKey || timeForVersion(t, host.settings().snapshotMinutes)) await addSavedVersion(t, key, content, how === 'automatically').catch(() => {});
    await host.writeDraft(t);
    host.addRecent(t);
    host.saveTabMeta(t);
    host.renderTabs();
    host.updateTitle();
    host.saveSessionSoon();
    if (how === 'automatically') host.updateStatus(tr('settings.files.autosave'), true); else void announceTelegram(t, how === 'first');
    return true;
  }
  async function announceTelegram(t: Tab, first: boolean): Promise<void> {
    const mark = await whenSettled(t);
    if (mark === 'sent') {
      if (first) toast(tr('telegram.toast.saved'), 'ok', { actions: [{ label: tr('telegram.toast.openChat'), icon: SEND_ICON, run: () => { void api.tgOpenBot(); } }] });
      else if (t === host.active()) host.updateStatus(tr('telegram.status.updated'));
    } else if (mark === 'waiting') toast(tr('telegram.offline'), 'info', { sub: tr('telegram.toast.later'), icon: SEND_ICON });
    else if (mark === 'failed' && !telegramState().halted) toast(tr('telegram.toast.notSent'), 'err', { sub: tr('telegram.toast.notSentHint'), actions: [retryAction(() => { void save(t); })] });
  }
  /** safe mode, and the widths of its blocks, are remembered under the name the document has from now on; `left`: see `withNewName` */
  function carryLock(t: Tab, left: string | null): void {
    host.settings().locked = withNewName(host.settings().locked, left, t);
    rememberRooms(host.settings(), t);
    host.persistSettings();
  }
  /** the text got new picture addresses on saving: only those change in the editor, so the caret and undo stay */
  function movePictures(t: Tab, before: string, after: string): void {
    const [from, to] = [pictureAddresses(before), pictureAddresses(after)];
    if (t.mode !== 'source' && from.length === to.length) {
      const { state, dispatch } = getView(t.crepe);
      const { tr: change } = state;
      const moved = new Map(from.map((raw, i) => [plainAddress(raw), plainAddress(to[i])]));
      state.doc.descendants((n, p) => { if (/image/.test(n.type.name) && moved.has(n.attrs.src)) change.setNodeAttribute(p, 'src', moved.get(n.attrs.src)); });
      dispatch(change.setMeta('addToHistory', false));
      if (documentMarkdown(t.crepe) === after) { host.contentChanged(t, after); return; }
    }
    host.setContent(t, after, { asSaved: true });
  }
  async function saveAll(): Promise<boolean> {
    host.tabs().forEach(host.catchUp);
    for (const t of host.tabs().filter((x) => x.dirty)) if (!(await save(t))) return false;
    return true;
  }
  return { save, saveAll, saveToTelegram };
}
