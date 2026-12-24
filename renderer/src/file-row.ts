// The rows inside a dialog or the save card: a file and its folder, a version, a thing that is about to change.
import { markedName, markedPath } from './marked-text.js';
import { dirOfText } from './text-direction.js';
import { ICON, el } from './ui.js';
import type { ElementChild } from './ui.js';

export interface MessageRow {
  icon: string;
  name: ElementChild | ElementChild[];
  sub?: ElementChild;
  end?: ElementChild;
}
export const messageRow = ({ icon, name, sub, end }: MessageRow): HTMLElement => el('div', { class: 'msg-row' },
  el('span', { class: 'msg-tile', html: icon }), el('span', { class: 'msg-tx' }, el('b', {}, name), sub ? el('small', {}, sub) : null), end);
/** a quieter line under the rows */
export const noteRow = (icon: string, text: string): HTMLElement => el('div', { class: 'msg-row note' }, el('span', { class: 'ic', html: icon }), el('span', {}, text));

export const fileName = (name: string): HTMLElement => el('span', { dir: dirOfText(name) ?? 'auto' }, markedName(name));
/** a long folder loses its start, so the part that holds the file stays readable */
export const folderPath = (folder: string): HTMLElement => el('span', { class: 'msg-path', title: folder }, `\u2066${markedPath(folder)}\u2069`);
export const fileRow = (name: string, folder?: string, end?: ElementChild): HTMLElement =>
  messageRow({ icon: ICON.file, name: fileName(name), sub: folder ? folderPath(folder) : null, end });
/** a white card around rows */
export const messageCard = (...rows: ElementChild[]): HTMLElement => el('div', { class: 'msg-list' }, rows);
/** a small quiet text at the end of a row */
export const rowEnd = (text: string): HTMLElement => el('span', { class: 'msg-end' }, text);
export const rowChip = (text: string): HTMLElement => el('span', { class: 'msg-chip' }, text);
