// The card after a save or an export: what was made, and what to do with it.
import { t as tr } from './i18n.js';
import { openOutside } from './open-outside.js';
import { SEND_ICON } from './telegram.js';
import { saveToast, toast } from './toast.js';
import type { SaveCardAction } from './types.js';
import { ICON, basename, dirname, fa } from './ui.js';

const api = window.api;

/** the save card's buttons for one file on disk */
const fileActions = (p: string, { open = false }: { open?: boolean } = {}): SaveCardAction[] => [
  open ? { icon: ICON.page, label: tr('common.open'), run: () => openOutside(p, { sure: true }) } : null,
  { icon: ICON.folder, label: tr('file.showInFolder'), run: () => api.reveal(p) },
  { icon: ICON.copy, label: tr('file.copyFile'), done: tr('common.copied'), run: async () => { const ok = await api.copyFile(p); if (!ok) toast(tr('toast.copyFileFailed'), 'err'); return ok; } },
].filter(Boolean);
const fmtOf = (p: string): string => (p.match(/\.([^.\\/]+)$/) || ['', ''])[1].toUpperCase();
const andList = (xs: string[]): string => (xs.length < 2 ? xs.join('') : xs.slice(0, -1).join(tr('common.listSep')) + tr('common.listAnd') + xs[xs.length - 1]);
/** a document saved through the save window (first save, save as), with any extra formats made alongside */
export function announceSave(docPath: string, others: string[] = [], failed = 0, toTelegram = false): void {
  const notes = [
    others.length ? { icon: ICON.download, text: tr('save.alongWith', { list: andList([...new Set(others.map(fmtOf))]) }) } : null,
    failed ? { icon: ICON.warn, text: tr('save.failedCount', { n: fa(failed) }) } : null,
    toTelegram ? { icon: SEND_ICON, text: tr('telegram.saveCard') } : null,
  ].filter(Boolean);
  saveToast({ title: tr('toast.saved'), files: [{ name: basename(docPath), folder: dirname(docPath) }], notes, actions: fileActions(docPath) });
}
/** exports made without saving the document itself */
export function announceFiles(files: string[]): void {
  if (!files.length) return;
  const last = files[files.length - 1];
  const one = files.length === 1;
  saveToast({
    title: one ? tr('save.exportedOne') : tr('save.exportedMany', { n: fa(files.length) }),
    files: files.map((path) => ({ name: basename(path), folder: dirname(path) })),
    actions: one ? fileActions(last, { open: true }) : fileActions(last).slice(0, 1),
  });
}
