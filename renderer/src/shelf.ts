// Documents whose tab was closed with unsaved work: nothing is asked, they wait in the «recent» lists.
import { DraftId } from './ids.js';
import { parseDraftAbout } from './drafts.js';
import { langDir, t as tr } from './i18n.js';
import { ICON, basename, el } from './ui.js';

const api = window.api;

export interface Shelved {
  id: DraftId;
  name: string;
  /** the file its changes belong to; null when it has none */
  path: string | null;
  telegramId: string | undefined;
  closedAt: number;
}

/** the latest first */
export async function shelvedDocs(): Promise<Shelved[]> {
  const found = await api.draftsClosed().catch(() => []);
  return found.map(({ id, about: raw }) => {
    const about = parseDraftAbout(raw);
    const path = about.path ?? null;
    return { id: DraftId.parse(id), name: path ? basename(path) : about.name ?? tr('doc.untitled'), path, telegramId: about.telegram, closedAt: about.closed ?? 0 };
  }).sort((a, b) => b.closedAt - a.closedAt);
}

export const unsavedChip = (): HTMLElement => el('span', { class: 'unsaved-chip' }, tr('status.unsaved'));

/** drops the unsaved work for good; the click does not reach the row under it */
export function dropButton(doc: Shelved, drop: () => void): HTMLElement {
  const label = tr(doc.path ? 'recent.dropChanges' : 'recent.dropDoc');
  const button = el('button', { class: 'unsaved-drop', type: 'button', title: label, 'aria-label': label, html: ICON.trash });
  for (const type of ['mousedown', 'dblclick']) button.addEventListener(type, (e) => { e.preventDefault(); e.stopPropagation(); });
  button.addEventListener('click', (e) => { e.stopPropagation(); drop(); });
  return button;
}

/** the line over a file whose unsaved changes came back with it */
export function backNote(toFile: () => void): HTMLElement {
  const note = el('div', { class: 'doc-note', dir: langDir(), role: 'status' }, el('span', { class: 'ic', html: ICON.history }), el('span', {}, tr('unsaved.back')),
    el('button', { class: 'btn', onclick: () => { note.remove(); toFile(); } }, tr('unsaved.toFile')),
    el('button', { class: 'icon-btn', title: tr('common.close'), 'aria-label': tr('common.close'), html: ICON.x, onclick: () => { note.remove(); } }));
  return note;
}
