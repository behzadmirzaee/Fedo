// «Save to» in the save window: a folder on this computer, the person's Telegram chat, or both at once.
import { t as tr } from './i18n.js';
import { markedName, markedPath } from './marked-text.js';
import { dirOfText } from './text-direction.js';
import { noticeParts } from './notice.js';
import { toast } from './toast.js';
import { ICON, basename, el } from './ui.js';
import { PLANE_ICON, telegramConnected, telegramState } from './telegram.js';
import type { SavePlace } from './save-memory.js';

const api = window.api;
const DESKTOP_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7.5 21h9M12 17v4M6.8 3h10.4C19.9 3 21.5 4.6 21.5 7.3v5.4c0 2.7-1.6 4.3-4.3 4.3H6.8C4.1 17 2.5 15.4 2.5 12.7V7.3C2.5 4.6 4.1 3 6.8 3z"/></svg>';
const DOCUMENTS_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15.7 16.2H8.5M15.7 12H8.5M11.3 7.9H8.5M15.9 2.75H8.1C5.3 2.75 3.75 4.4 3.75 7.2v9.6c0 2.9 1.55 4.45 4.35 4.45h7.8c2.8 0 4.35-1.55 4.35-4.45V7.2c0-2.8-1.55-4.45-4.35-4.45z"/></svg>';

export interface PlacesOptions {
  /** the folder to start from; empty when none is known */
  folder: string;
  desktop: string | undefined;
  documents: string | undefined;
  place: SavePlace;
  /** a document that already has a file keeps one: Telegram can only be added to it */
  needsFolder: boolean;
  changed(): void;
  /** the extension is on but not connected yet */
  connect(): void;
}

export interface Places {
  node: HTMLElement;
  folder(): string;
  toFolder(): boolean;
  toTelegram(): boolean;
}

const samePlace = (a: string, b: string): boolean => a.replace(/[\\/]+/g, '/').toLowerCase() === b.replace(/[\\/]+/g, '/').toLowerCase();

export function createPlaces({ folder: startFolder, desktop, documents, place, needsFolder, changed, connect }: PlacesOptions): Places {
  const offered = telegramConnected();
  let folder = startFolder;
  let toTelegram = offered && place !== 'folder';
  let toFolder = needsFolder || !toTelegram || place !== 'telegram';

  const boxIcon = el('span', { class: 'ic' });
  const boxText = el('span', { class: 'sv-path' });
  const row = el('div', { class: 'sv-quick', dir: 'ltr' });
  const note = el('div', { class: 'notice k-warn sv-notice', role: 'status', hidden: true });

  const known = [
    { name: 'Desktop', path: desktop, icon: DESKTOP_ICON },
    { name: 'Documents', path: documents, icon: DOCUMENTS_ICON },
  ].flatMap(({ path, ...rest }) => (path ? [{ ...rest, path }] : []));

  function set(next: { folder?: string; toFolder?: boolean; toTelegram?: boolean }): void {
    folder = next.folder ?? folder;
    const wantsFolder = next.toFolder ?? toFolder;
    const wantsTelegram = next.toTelegram ?? toTelegram;
    if (!wantsFolder && !wantsTelegram) { toast(tr('save.minOnePlace'), 'info'); return; }
    toFolder = wantsFolder || needsFolder;
    toTelegram = wantsTelegram;
    paint();
    changed();
  }
  const chip = (on: boolean, icon: string, name: string, title: string, press: () => void): HTMLElement =>
    el('button', { class: `sv-q${on ? ' on' : ''}`, type: 'button', title, 'aria-pressed': String(on), onclick: press },
      el('span', { class: 'qi', html: icon }), el('span', { dir: dirOfText(name) ?? 'auto' }, markedName(name)), el('span', { class: 'ck', html: ICON.check }));

  function folderChip({ name, path, icon }: { name: string; path: string; icon: string }): HTMLElement {
    const on = toFolder && samePlace(path, folder);
    return chip(on, icon, name, path, () => {
      // pressing the chosen folder lets go of it, once there is another place to save to
      if (!on) set({ folder: path, toFolder: true }); else if (offered && !needsFolder) set({ toFolder: false });
    });
  }
  function telegramChip(): HTMLElement {
    if (!offered) return el('button', { class: 'sv-q', type: 'button', onclick: connect }, el('span', { class: 'qi', html: PLANE_ICON }), el('span', {}, tr('save.connectTelegram')));
    return chip(toTelegram, PLANE_ICON, tr('telegram.short'), tr('save.telegramChat'), () => { set({ toTelegram: !toTelegram }); });
  }

  function paint(): void {
    boxIcon.innerHTML = toFolder ? ICON.folder : PLANE_ICON;
    boxIcon.classList.toggle('telegram-ic', !toFolder);
    const text = toFolder ? folder || tr('save.notSelected') : tr('save.telegramChat');
    boxText.textContent = toFolder ? markedPath(text) : text;
    boxText.title = text;
    boxText.dir = toFolder ? 'ltr' : 'auto';
    // another folder than these two gets a chip as well, so it can be let go of like them
    const other = offered && folder && !known.some(({ path }) => samePlace(path, folder)) ? [{ name: basename(folder.replace(/[\\/]+$/, '')) || folder, path: folder, icon: ICON.folder }] : [];
    const focused = [...row.children].findIndex((node) => node === document.activeElement);
    row.replaceChildren(...[...known, ...other].map(folderChip));
    if (telegramState().enabled) row.append(el('span', { class: 'sv-or', 'aria-hidden': 'true' }), telegramChip());
    const next = row.children[focused];
    if (next instanceof HTMLElement) next.focus();
    const away = toTelegram && (telegramState().offline || !navigator.onLine);
    note.hidden = !away;
    if (away) note.replaceChildren(...noticeParts({ kind: 'warn', title: tr('save.telegramAway'), icon: ICON.clock }));
  }
  paint();

  const box = el('div', { class: 'sv-folder', dir: 'ltr' }, boxIcon, boxText,
    el('button', { class: 'hb', type: 'button', onclick: async () => {
      const chosen = await api.openFolderDialog();
      if (chosen) set({ folder: chosen, toFolder: true });
    } }, tr('save.changeFolder')));
  return { node: el('div', {}, box, row, note), folder: () => folder, toFolder: () => toFolder, toTelegram: () => toTelegram };
}
