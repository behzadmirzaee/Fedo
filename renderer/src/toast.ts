// The short messages over the document, one at a time: a toast, and the card after a save or an export.
import { closestFrom } from './dom.js';
import { t as tr, langDir } from './i18n.js';
import { fileRow, noteRow } from './file-row.js';
import { BANG_ICON, NEWS_ICON, UNDO_ICON } from './message-icons.js';
import type { SaveCard, SaveCardAction, ToastAction, ToastKind, ToastOptions } from './types.js';
import { keysHere } from './mac-keys.js';
import { ICON, el } from './ui.js';

const GLYPH: Readonly<Record<ToastKind, string>> = { ok: ICON.check, info: NEWS_ICON, warn: BANG_ICON, err: BANG_ICON, neutral: NEWS_ICON };
/** long enough to read: a line of news, two lines, and one with something to press */
const SHORT_MS = 2200;
const LONGER_MS = 4000;
const ACTION_MS = 7000;
const CARD_MS = 9000;
/** what is left after the pointer leaves a message that was about to go */
const LAST_MS = 800;
const COPIED_MS = 1800;
const LEAVE_MS = 160;
const EDGE = 16;
/** below this the button goes under the text instead of squeezing it */
const NARROW = 520;
/** two side panels can leave the document narrower than a message can be: then it may reach over them */
const LEAST_ROOM = 380;
const RING_LENGTH = 79;

/** «برگرداندن», for a message about something that can be taken back */
export const undoAction = (run: () => unknown, keys?: readonly string[]): ToastAction => ({ label: tr('common.undo'), icon: UNDO_ICON, run, ...(keys ? { keys } : {}) });
export const retryAction = (run: () => unknown): ToastAction => ({ label: tr('common.retry'), icon: ICON.refresh, run });

/** keeps the message in the middle of the document, or of the window when a dialog covers it */
function placeOverDocument(node: HTMLElement): void {
  const sheet = document.querySelector<HTMLElement>('#split-wrap');
  const place = (): void => {
    if (!node.isConnected) { watcher.disconnect(); window.removeEventListener('resize', place); return; }
    const covered = document.querySelector('.overlay') !== null;
    const box = !sheet || covered ? { left: 0, width: innerWidth } : sheet.getBoundingClientRect();
    const room = Math.min(Math.max(box.width, LEAST_ROOM), innerWidth) - 2 * EDGE;
    node.style.setProperty('--room', `${room}px`);
    node.classList.remove('narrow');
    node.classList.toggle('narrow', room < NARROW && node.scrollWidth >= Math.floor(room) - 1);
    const half = node.offsetWidth / 2 + EDGE;
    node.style.left = `${Math.min(Math.max(box.left + box.width / 2, half), innerWidth - half)}px`;
  };
  const watcher = new ResizeObserver(place);
  if (sheet) watcher.observe(sheet);
  window.addEventListener('resize', place);
  place();
}
/** takes the message away after `ms`; the pointer resting on it stops the clock, and so does a focused button */
function countDown(node: HTMLElement, ms: number, close: () => void, ring?: SVGElement): void {
  const clock = ring
    ? ring.animate([{ strokeDashoffset: 0 }, { strokeDashoffset: RING_LENGTH }], { duration: ms, fill: 'forwards' })
    : node.animate([], { duration: ms });
  clock.onfinish = close;
  const hold = (): void => { if (clock.playState === 'running') clock.pause(); };
  const goOn = (): void => {
    if (clock.playState !== 'paused' || node.matches(':hover') || node.querySelector(':focus-visible')) return;
    clock.currentTime = Math.min(Number(clock.currentTime), ms - LAST_MS);
    clock.play();
  };
  node.addEventListener('mouseenter', hold);
  node.addEventListener('mouseleave', goOn);
  node.addEventListener('focusin', () => { if (node.querySelector(':focus-visible')) hold(); });
  node.addEventListener('focusout', () => { requestAnimationFrame(goOn); });
  requestAnimationFrame(() => requestAnimationFrame(() => { if (node.matches(':hover')) hold(); }));
}
function show(node: HTMLElement): void {
  document.querySelectorAll('.toast').forEach((old) => old.remove());
  node.classList.toggle('over-window', document.querySelector('.overlay') !== null);
  document.body.append(node);
  node.addEventListener('mousedown', (e) => { if (closestFrom(e.target, 'button')) e.preventDefault(); }); // the caret stays in the text
  placeOverDocument(node);
}
const closeButton = (close: () => void, ...inside: Node[]): HTMLElement =>
  el('button', { class: 'msg-x', type: 'button', title: tr('common.close'), 'aria-label': tr('common.close'), onclick: close }, ...inside, el('span', { class: 'ic', html: ICON.x }));
const keyChips = (keys: readonly string[]): HTMLElement => el('span', { class: 'kb', dir: 'ltr' }, keysHere(keys.join('+')).map((key) => el('kbd', {}, key)));

/** says one thing over the document; an error stays until it is closed, the rest leaves by itself */
export function toast(text: string, kind: ToastKind, { sub, icon, busy = false, actions = [], ms }: ToastOptions = {}): HTMLElement {
  const stays = kind === 'err';
  const buttons = actions.map((action) => el('button', { class: 'toast-btn' + (action.quiet ? ' quiet' : ''), type: 'button', onclick: () => { node.remove(); action.run(); } },
    action.icon ? el('span', { class: 'ic', html: action.icon }) : null, el('span', { class: 'lb' }, action.label), action.keys ? keyChips(action.keys) : null));
  const node: HTMLElement = el('div', { class: `toast k-${kind}` + (sub ? ' two' : '') + (buttons.length || stays ? ' acts' : ''), dir: langDir(), role: kind === 'err' || kind === 'warn' ? 'alert' : 'status' },
    el('span', { class: 'msg-dot' + (busy ? ' busy' : ''), html: busy ? ICON.refresh : icon ?? GLYPH[kind] }),
    el('span', { class: 'tm' }, el('span', {}, text), sub ? el('small', {}, sub) : null),
    buttons, stays ? closeButton(() => { node.remove(); }) : null);
  show(node);
  if (!stays && !busy) countDown(node, ms ?? (buttons.length ? ACTION_MS : sub || kind === 'warn' ? LONGER_MS : SHORT_MS), () => { node.remove(); });
  return node;
}

function cardButton(action: SaveCardAction, close: () => void): HTMLElement {
  const icon = el('span', { class: 'ic', html: action.icon });
  const label = el('span', {}, action.label);
  const button = el('button', { class: 'card-btn', type: 'button' }, icon, label);
  const press = async (): Promise<void> => {
    const worked = await action.run();
    if (!action.done) { close(); return; }
    if (worked === false) return;
    button.classList.add('done');
    icon.innerHTML = ICON.check;
    label.textContent = action.done;
    setTimeout(() => { button.classList.remove('done'); icon.innerHTML = action.icon; label.textContent = action.label; }, COPIED_MS);
  };
  button.addEventListener('click', () => { void press(); });
  return button;
}
/** after a save or an export: what was made, where it is, and what to do with it */
export function saveToast({ title, files, notes = [], actions }: SaveCard): HTMLElement {
  const ringBox = el('span', { class: 'msg-ring', html: `<svg viewBox="0 0 28 28" aria-hidden="true"><circle cx="14" cy="14" r="12.5" stroke-dasharray="${RING_LENGTH}"/></svg>` });
  const close = (): void => { card.classList.add('out'); setTimeout(() => { card.remove(); }, LEAVE_MS); };
  const card: HTMLElement = el('div', { class: 'toast save-card k-ok', dir: langDir(), role: 'status' },
    el('div', { class: 'card-head' }, el('span', { class: 'msg-dot', html: ICON.check }), el('span', {}, title), closeButton(close, ringBox)),
    el('div', { class: 'msg-list' }, files.map(({ name, folder }) => fileRow(name, folder)), notes.map(({ icon, text }) => noteRow(icon, text))),
    el('div', { class: 'card-acts' }, actions.map((action) => cardButton(action, close))));
  show(card);
  countDown(card, CARD_MS, close, ringBox.querySelector('circle') ?? undefined);
  return card;
}
