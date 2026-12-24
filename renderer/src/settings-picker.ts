// The searchable list that opens under a settings button (fonts).
import { langDir, t as tr } from './i18n.js';
import { foldText } from './settings-search.js';
import { ICON, el } from './ui.js';

const GAP = 6;
const EDGE = 12;
const LIST_HEIGHT = 288;
const MIN_WIDTH = 252;

export interface PickerItem {
  id: string;
  name: string;
  /** a second, quiet text at the row's far end */
  sample?: string;
  font?: string;
}
export interface PickerGroup {
  name: string;
  items: readonly PickerItem[];
}
export interface PickerOptions {
  label: string;
  search: string;
  current: string;
  groups: Promise<readonly PickerGroup[]> | readonly PickerGroup[];
  /** the item under the pointer or the keys; null when there is none any more */
  peek?: (id: string | null) => void;
  pick: (id: string) => void;
}

let closeOpen: (() => void) | null = null;
export const closePicker = (): void => closeOpen?.();
export const pickerOpen = (): boolean => closeOpen !== null;

export function openPicker(anchor: HTMLElement, options: PickerOptions): void {
  const again = anchor.getAttribute('aria-expanded') === 'true';
  closePicker();
  if (again) return;

  const query = el('input', { type: 'text', placeholder: options.search, 'aria-label': options.search, spellcheck: 'false' });
  const list = el('div', { class: 'pref-picker-list', role: 'listbox', 'aria-label': options.label });
  const box = el('div', { class: 'pref-picker', dir: langDir() }, el('label', { class: 'pref-picker-search' }, el('span', { class: 'pref-ic small', html: ICON.search }), query), list);
  let groups: readonly PickerGroup[] = [];
  let rows: { id: string; node: HTMLElement }[] = [];
  let at = -1;

  const focusRow = (next: number): void => {
    if (!rows.length) return;
    at = (next + rows.length) % rows.length;
    rows.forEach((row, i) => row.node.classList.toggle('at', i === at));
    rows[at].node.scrollIntoView({ block: 'nearest' });
    options.peek?.(rows[at].id);
  };
  const close = (): void => {
    document.removeEventListener('mousedown', outside, true);
    document.removeEventListener('keydown', onKey, true);
    window.removeEventListener('resize', close);
    box.remove();
    anchor.setAttribute('aria-expanded', 'false');
    closeOpen = null;
    options.peek?.(null);
  };
  const pick = (id: string): void => { close(); options.pick(id); anchor.focus(); };
  const drawRow = (item: PickerItem): HTMLElement => {
    const font = item.font ? `font-family:${item.font}` : null;
    const on = item.id === options.current;
    const node = el('button', { class: 'pref-picker-row' + (on ? ' on' : ''), role: 'option', 'aria-selected': String(on), tabindex: '-1', onclick: () => pick(item.id) },
      el('span', { style: font }, item.name), item.sample ? el('span', { class: 'sample', style: font }, item.sample) : null);
    node.addEventListener('mouseenter', () => options.peek?.(item.id));
    rows.push({ id: item.id, node });
    return node;
  };
  const paint = (): void => {
    const wanted = foldText(query.value).trim();
    rows = [];
    at = -1;
    const shown = groups.map((group) => ({ name: group.name, items: group.items.filter((item) => !wanted || foldText(`${item.name} ${item.id}`).includes(wanted)) }))
      .filter((group) => group.items.length > 0);
    list.replaceChildren(...shown.flatMap((group) => [el('div', { class: 'pref-picker-head' }, group.name), ...group.items.map(drawRow)]));
    if (!shown.length) list.append(el('div', { class: 'pref-picker-none' }, tr('settings.picker.none')));
    list.querySelector('.on')?.scrollIntoView({ block: 'center' });
  };
  const place = (): void => {
    const r = anchor.getBoundingClientRect();
    const width = Math.max(MIN_WIDTH, r.width);
    const below = innerHeight - r.bottom - GAP - EDGE;
    const above = r.top - GAP - EDGE;
    const up = below < LIST_HEIGHT && above > below;
    box.style.width = `${width}px`;
    box.style.left = `${Math.max(EDGE, Math.min(langDir() === 'rtl' ? r.right - width : r.left, innerWidth - width - EDGE))}px`;
    box.style.maxHeight = `${Math.min(LIST_HEIGHT, up ? above : below)}px`;
    if (up) box.style.bottom = `${innerHeight - r.top + GAP}px`;
    else box.style.top = `${r.bottom + GAP}px`;
  };
  const outside = (e: MouseEvent): void => {
    if (e.target instanceof Node && !box.contains(e.target) && !anchor.contains(e.target)) close();
  };
  const onKey = (e: KeyboardEvent): void => {
    if (e.key === 'Escape') { close(); anchor.focus(); }
    else if (e.key === 'ArrowDown') focusRow(at + 1);
    else if (e.key === 'ArrowUp') focusRow(at < 0 ? rows.length - 1 : at - 1);
    else if (e.key === 'Enter' && at >= 0) pick(rows[at].id);
    else if (e.key === 'Enter' && rows.length === 1) pick(rows[0].id);
    else if (e.key === 'Tab') close();
    else return;
    if (e.key === 'Tab') return;
    e.preventDefault();
    e.stopPropagation();
  };

  list.addEventListener('mouseleave', () => options.peek?.(null));
  query.addEventListener('input', paint);
  document.addEventListener('mousedown', outside, true);
  document.addEventListener('keydown', onKey, true);
  window.addEventListener('resize', close);
  closeOpen = close;
  anchor.setAttribute('aria-expanded', 'true');
  (anchor.closest('.modal') ?? document.body).append(box);
  place();
  if (options.groups instanceof Promise) void options.groups.then((found) => { groups = found; if (closeOpen === close) paint(); });
  else { groups = options.groups; paint(); }
  query.focus();
}
