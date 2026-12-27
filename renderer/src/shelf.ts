// Documents whose tab was closed with unsaved work: nothing is asked, they wait in the «recent» lists.
import { DraftId } from './ids.js';
import { parseDraftAbout } from './drafts.js';
import { t as tr } from './i18n.js';
import { UNDO_ICON } from './message-icons.js';
import { notice } from './notice.js';
import { telegramState } from './telegram.js';
import { savedInTelegram } from './telegram-state.js';
import type { Tab } from './types.js';
import { ICON, basename, el } from './ui.js';

const api = window.api;

export interface Shelved {
  id: DraftId;
  name: string;
  /** the file its changes belong to; null when it has none */
  path: string | null;
  telegramId: string | undefined;
  /** it was opened from there or saved there, not only sent along as a draft */
  fromTelegram: boolean;
  closedAt: number;
}

/** the latest first */
export async function shelvedDocs(): Promise<Shelved[]> {
  const found = await api.draftsClosed().catch(() => []);
  return found.map(({ id, about: raw }) => {
    const about = parseDraftAbout(raw);
    const path = about.path ?? null;
    return { id: DraftId.parse(id), name: path ? basename(path) : about.name ?? tr('doc.untitled'), path, telegramId: about.telegram, fromTelegram: !!about.fetched, closedAt: about.closed ?? 0 };
  }).sort((a, b) => b.closedAt - a.closedAt);
}

export const unsavedChip = (): HTMLElement => el('span', { class: 'unsaved-chip' }, tr('status.unsaved'));

/** whether the document is still there without its unsaved changes */
export const hasSavedText = (doc: Pick<Tab, 'path' | 'telegramId' | 'fromTelegram'>): boolean => doc.path !== null || savedInTelegram(telegramState(), doc);
export const dropLabel = (doc: Shelved): string => tr(hasSavedText(doc) ? 'recent.dropChanges' : 'recent.dropDoc');

/** drops the unsaved work for good; the click does not reach the row under it */
export function dropButton(doc: Shelved, drop: () => void): HTMLElement {
  const label = dropLabel(doc);
  const button = el('button', { class: 'unsaved-drop', type: 'button', title: label, 'aria-label': label, html: ICON.trash });
  for (const type of ['mousedown', 'dblclick']) button.addEventListener(type, (e) => { e.preventDefault(); e.stopPropagation(); });
  button.addEventListener('click', (e) => { e.stopPropagation(); drop(); });
  return button;
}

/** the line over a file whose unsaved changes came back with it */
export function backNote(toFile: () => void): HTMLElement {
  const note: HTMLElement = notice({ kind: 'info', title: tr('unsaved.back'), icon: ICON.history, className: 'doc-note', onClose: () => { note.remove(); },
    actions: [{ label: tr('unsaved.toFile'), icon: UNDO_ICON, run: () => { note.remove(); toFile(); } }] });
  return note;
}
