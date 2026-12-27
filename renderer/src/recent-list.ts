// The sidebar's «recent» list: a card for each day, one row for each document.
import { closestFrom } from './dom.js';
import { langLocale, t as tr } from './i18n.js';
import { markedName, markedText } from './marked-text.js';
import { recentAddress } from './recent-documents.js';
import type { RecentRow } from './recent-documents.js';
import { daysAgo, groupByDay, recentDay, splitName, withoutMarkdownExt } from './recent-days.js';
import type { RecentDay } from './recent-days.js';
import { dropButton } from './shelf.js';
import { dirOfText } from './text-direction.js';
import type { Shelved } from './types.js';
import { ICON, basename, dirname, el, faClock, relTime } from './ui.js';

export interface ShownRow extends RecentRow {
  exists: boolean;
}
export interface RecentActions {
  open: (row: ShownRow) => void;
  /** takes a file or a document in Telegram off the list */
  remove: (row: ShownRow) => void;
  /** drops the unsaved work of a closed tab */
  drop: (left: Shelved) => void;
  menu: (row: ShownRow, e: MouseEvent) => void;
  /** where a document without a file is */
  whereKept: (row: RecentRow) => string;
}

const ROW = '.recent-row';
const MAIN = '.recent-main';
const DAY_LABEL: Readonly<Record<RecentDay, string>> = { today: 'time.today', yesterday: 'time.yesterday', older: 'sidebar.older' };

function shortDate(time: number, now: number): string {
  const sameYear = new Date(time).getFullYear() === new Date(now).getFullYear();
  const format: Intl.DateTimeFormatOptions = daysAgo(time, now) < 7 ? { weekday: 'long' }
    : { day: 'numeric', month: 'long', ...(sameYear ? {} : { year: 'numeric' }) };
  return new Intl.DateTimeFormat(langLocale(), format).format(time);
}

function shortTime(time: number, now: number): string {
  if (!time) return '';
  const day = recentDay(time, now);
  if (day === 'today') return relTime(time);
  return day === 'yesterday' ? faClock(time) : shortDate(time, now);
}

export const nameOf = (row: RecentRow): string => (row.path ? basename(row.path) : row.telegram?.name ?? row.left?.name ?? '');

function nameLine(name: string): HTMLElement {
  const dir = dirOfText(name) ?? 'ltr';
  const [start, end] = splitName(name);
  return el('span', { class: 'recent-name', dir }, el('span', { class: 'start' }, end ? markedText(start, dir) : markedName(name)),
    end ? el('span', { class: 'end' }, end) : null);
}

function aboutLine(row: ShownRow, now: number, actions: RecentActions): HTMLElement {
  const place = row.path ? basename(dirname(row.path)) : actions.whereKept(row);
  const first = row.exists ? el('bdi', {}, place) : el('span', { class: 'gone' }, tr('sidebar.notFound'));
  const second = row.left ? el('span', { class: 'unsaved' }, tr('status.unsaved')) : shortTime(row.time, now);
  return el('span', { class: 'recent-about' }, first, second ? ' · ' : null, second || null);
}

function removeButton(row: ShownRow, actions: RecentActions): HTMLElement {
  if (row.left) { const { left } = row; return dropButton(left, () => { actions.drop(left); }); }
  const label = tr('sidebar.removeFromList');
  return el('button', { class: 'recent-remove', type: 'button', title: label, 'aria-label': label, html: ICON.x, onclick: () => { actions.remove(row); } });
}

function rowOf(row: ShownRow, now: number, actions: RecentActions): HTMLElement {
  const name = nameOf(row);
  const tip = row.exists ? row.path ?? name : `${row.path}\n${tr('sidebar.fileMissing')}`;
  const item = el('div', { class: row.exists ? 'recent-row' : 'recent-row missing', role: 'listitem', 'data-address': recentAddress(row) },
    el('button', { class: 'recent-main', type: 'button', title: tip, onclick: () => { actions.open(row); } },
      nameLine(withoutMarkdownExt(name)), aboutLine(row, now, actions)),
    removeButton(row, actions));
  item.addEventListener('contextmenu', (e) => { e.preventDefault(); actions.menu(row, e); });
  item.addEventListener('keydown', (e) => {
    if (e.key !== 'Delete') return;
    e.preventDefault();
    if (row.left) actions.drop(row.left); else actions.remove(row);
  });
  return item;
}

const emptyList = (): HTMLElement => el('div', { class: 'recent-empty' }, el('span', { class: 'ic', html: ICON.history }),
  el('b', {}, tr('sidebar.recentEmptyTitle')), el('span', {}, tr('sidebar.recentEmpty')));

const mainsIn = (body: HTMLElement): HTMLElement[] => [...body.querySelectorAll<HTMLElement>(MAIN)];

/** Up and down go from row to row. One listener on the list, whatever is drawn in it. */
export function installRecentKeys(body: HTMLElement): void {
  body.addEventListener('keydown', (e) => {
    const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
    const main = step ? closestFrom(e.target, ROW)?.querySelector<HTMLElement>(MAIN) : null;
    if (!main) return;
    e.preventDefault();
    const mains = mainsIn(body);
    mains[mains.indexOf(main) + step]?.focus();
  });
}

/** Marks the row of the document in front. */
export function markRecentCurrent(body: HTMLElement, isCurrent: (address: string) => boolean): void {
  for (const row of body.querySelectorAll<HTMLElement>(ROW)) {
    const on = !!row.dataset.address && isCurrent(row.dataset.address);
    row.classList.toggle('current', on);
    row.querySelector(MAIN)?.setAttribute('aria-current', String(on));
  }
}

/** Draws the list again; the keyboard stays on the same place in it. */
export function drawRecent(body: HTMLElement, rows: readonly ShownRow[], actions: RecentActions): void {
  const focused = closestFrom(document.activeElement, ROW);
  const at = focused && body.contains(focused) ? [...body.querySelectorAll(ROW)].indexOf(focused) : -1;
  const now = Date.now();
  body.replaceChildren(...(rows.length ? groupByDay(rows, now).flatMap(({ day, rows: ofDay }) => [
    el('div', { class: 'recent-day' }, tr(DAY_LABEL[day])),
    el('div', { class: 'recent-card', role: 'list', 'aria-label': tr(DAY_LABEL[day]) }, ofDay.map((row) => rowOf(row, now, actions))),
  ]) : [emptyList()]));
  if (at < 0) return;
  const mains = mainsIn(body);
  mains[Math.min(at, mains.length - 1)]?.focus();
}
