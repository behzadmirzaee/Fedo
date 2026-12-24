// A note that stays in the page: over a document, in the save window, in the settings or in the assistant's card.
import { t as tr, langDir } from './i18n.js';
import { BANG_ICON, NEWS_ICON } from './message-icons.js';
import { ICON, el } from './ui.js';
import type { ElementChild } from './ui.js';

export type NoticeKind = 'info' | 'warn' | 'err';
export interface NoticeAction {
  label: string;
  run: () => unknown;
  icon?: string;
  tone?: 'primary' | 'danger';
}
export interface NoticeOptions {
  kind: NoticeKind;
  title?: ElementChild;
  text?: ElementChild | ElementChild[];
  icon?: string;
  actions?: readonly NoticeAction[];
  /** the buttons go under the text, for a narrow place */
  below?: boolean;
  onClose?: () => void;
  className?: string;
}

const GLYPH: Readonly<Record<NoticeKind, string>> = { info: NEWS_ICON, warn: BANG_ICON, err: BANG_ICON };

function actionButton({ label, run, icon, tone }: NoticeAction): HTMLElement {
  return el('button', { class: 'notice-btn' + (tone ? ` ${tone}` : ''), type: 'button', onclick: run }, icon ? el('span', { class: 'ic', html: icon }) : null, el('span', {}, label));
}
/** the inside of a note, for one that is kept and filled again */
export function noticeParts({ kind, title, text, icon, actions = [], below = false, onClose }: NoticeOptions): Node[] {
  const buttons = actions.length ? el('span', { class: 'notice-acts' }, actions.map(actionButton)) : null;
  return [
    el('span', { class: 'msg-dot', html: icon ?? GLYPH[kind] }),
    el('span', { class: 'notice-tx' }, title ? el(text ? 'b' : 'span', {}, title) : null, text ? el('small', {}, text) : null, below ? buttons : null),
    below ? null : buttons,
    onClose ? el('button', { class: 'msg-x', type: 'button', title: tr('common.close'), 'aria-label': tr('common.close'), html: ICON.x, onclick: onClose }) : null,
  ].filter((part) => part !== null);
}
export function notice(options: NoticeOptions): HTMLElement {
  const { kind, className } = options;
  return el('div', { class: `notice k-${kind}` + (options.text ? ' two' : '') + (className ? ` ${className}` : ''), dir: langDir(), role: kind === 'err' ? 'alert' : 'status' }, noticeParts(options));
}
