// The settings window: the list of pages with its search on one side, the open page on the other.
// Every page is drawn when it opens, so it always shows the settings as they are now.
import { keepFocus } from './focus-back.js';
import { t as tr, langDir } from './i18n.js';
import { fitSettingsInk } from './settings-ink.js';
import { drawSetting, goArrow, keepTabInside, prefButton, prefCard, prefIconButton } from './settings-kit.js';
import type { SettingSpec } from './settings-kit.js';
import { closePicker, pickerOpen } from './settings-picker.js';
import { findSettings } from './settings-search.js';
import type { Found } from './settings-search.js';
import { ICON, el, fa } from './ui.js';

export interface SettingsView {
  title: string;
  /** what stands beside the title */
  beside?: HTMLElement;
  /** a page inside another one: where its back button leads */
  back?: { label: string; run: () => void };
  body: HTMLElement[];
}
export interface SettingsPage {
  id: string;
  name: string;
  icon: string;
  color: string;
  /** a line in the list separates the groups; the last one stays at the bottom */
  group: 'document' | 'tools' | 'about';
  view: () => SettingsView;
  /** what the search finds here */
  settings: () => SettingSpec[];
  /** what the list shows at the end of the page's name */
  listEnd?: () => HTMLElement | null;
  /** runs when the page comes up, not when it is drawn again */
  onOpen?: () => void;
}
/** a page that opens from another one: `parent` stays marked in the list */
export interface SettingsSubPage {
  id: string;
  parent: string;
  view: () => SettingsView;
}
export interface SettingsShell {
  go: (id: string) => void;
  /** a step inside the open page, such as a form */
  show: (view: SettingsView) => void;
  /** draws the ends of the list again */
  refreshList: () => void;
}
interface OpenWindow extends SettingsShell {
  fitColors: () => void;
}
export interface SettingsWindowOptions {
  pages: (shell: SettingsShell) => { pages: SettingsPage[]; subPages: SettingsSubPage[] };
  /** calls `refreshList` when something the list shows has changed, for as long as `box` is on the page */
  watch: (box: HTMLElement, refreshList: () => void) => void;
}

/** a list or a sheet over the window takes the keys itself */
const covered = (): boolean => pickerOpen() || document.querySelector('.menu, .fd-mpop, .ex-sheet-wrap') !== null;

function buildWindow({ pages: makePages, watch }: SettingsWindowOptions, closed: () => void): OpenWindow {
  const focusBack = keepFocus();
  /** where each page was left, for coming back from one of its inner pages */
  const scrolls = new Map<string, number>();
  let current = '';
  /** while searching: how many settings were found on each page */
  let counts: Map<string, number> | null = null;

  const query = el('input', { type: 'text', placeholder: tr('settings.searchPlaceholder'), 'aria-label': tr('settings.searchPlaceholder'), spellcheck: 'false' });
  const clear = el('button', { class: 'pref-clear', title: tr('settings.clearSearch'), 'aria-label': tr('settings.clearSearch'), html: ICON.x, hidden: true });
  const searchBox = el('label', { class: 'pref-search' }, el('span', { class: 'pref-ic', html: ICON.search }), query, clear);
  const nav = el('nav', { class: 'pref-nav', 'aria-label': tr('settings.title') }, el('div', { class: 'pref-search-place' }, searchBox));
  const head = el('header', { class: 'pref-head' });
  const body = el('div', { class: 'pref-body' });
  const box = el('div', { class: 'modal pref-modal', dir: langDir(), role: 'dialog', 'aria-modal': 'true', 'aria-label': tr('settings.title'), tabindex: '-1' }, nav, el('div', { class: 'pref-main' }, head, body));
  const overlay = el('div', { class: 'overlay' }, box);

  const searching = (): boolean => query.value.trim() !== '';
  const closeButton = (): HTMLElement => prefIconButton(tr('common.close'), ICON.x, () => close());

  function draw(view: SettingsView): void {
    closePicker();
    const back = view.back ? prefIconButton(view.back.label, ICON.chevron, view.back.run) : null;
    back?.classList.add('back');
    const end = closeButton();
    end.classList.add('close');
    head.replaceChildren(...[back, el('h2', {}, view.title), view.beside, end].filter((node) => !!node));
    body.replaceChildren(...view.body);
    if (!box.contains(document.activeElement)) box.focus({ preventScroll: true });
  }
  const shell: SettingsShell = {
    go(id) {
      const before = current;
      if (!searching() && before) scrolls.set(before, body.scrollTop);
      query.value = '';
      clear.hidden = true;
      counts = null;
      current = subPages.some((x) => x.id === id) || pages.some((x) => x.id === id) ? id : pages[0].id;
      const page = subPages.find((x) => x.id === current) ?? pages.find((x) => x.id === current);
      draw(page.view());
      body.scrollTop = before !== current && pageOf(before) === current ? scrolls.get(current) ?? 0 : 0;
      paintList();
      if (before !== current) pages.find((x) => x.id === current)?.onOpen?.();
    },
    show(view) {
      draw(view);
      body.scrollTop = 0;
    },
    refreshList: paintList,
  };
  const { pages, subPages } = makePages(shell);
  const pageOf = (id: string): string => subPages.find((x) => x.id === id)?.parent ?? id;

  // ---------- the list ----------
  const ends = new Map<string, HTMLElement>();
  const listRow = (page: SettingsPage): HTMLElement => {
    const end = el('span', { class: 'pref-nav-end' });
    ends.set(page.id, end);
    return el('button', { class: 'pref-nav-row', 'data-id': page.id, title: page.name, onclick: () => shell.go(page.id) },
      el('span', { class: 'pref-sq', style: `background:${page.color}`, html: page.icon }), el('span', { class: 'pref-nav-name' }, page.name), end);
  };
  const rows = pages.map((page, i) => ({ page, node: listRow(page), first: i > 0 && page.group !== pages[i - 1].group }));
  for (const { page, node, first } of rows) {
    if (first) nav.append(el('div', { class: page.group === 'about' ? 'pref-nav-gap' : 'pref-nav-line' }));
    nav.append(node);
  }
  function paintList(): void {
    for (const { page, node } of rows) {
      const on = !counts && page.id === pageOf(current);
      node.classList.toggle('on', on);
      node.classList.toggle('dim', !!counts && !counts.has(page.id));
      node.setAttribute('aria-current', on ? 'page' : 'false');
      const found = counts?.get(page.id);
      const end = counts ? (found ? el('span', { class: 'pref-count' }, el('span', { 'data-ink': 'latin' }, fa(found))) : null) : page.listEnd?.() ?? null;
      ends.get(page.id)?.replaceChildren(...(end ? [end] : []));
    }
  }

  // ---------- the search ----------
  const openPage = (page: SettingsPage): HTMLElement => el('button', { class: 'pref-found', onclick: () => shell.go(page.id) },
    el('span', { class: 'pref-sq', style: `background:${page.color}`, html: page.icon }), el('b', {}, page.name),
    el('span', { class: 'pref-link' }, tr('settings.openSection'), goArrow()));
  const nothing = (): HTMLElement => el('div', { class: 'pref-empty' }, el('b', {}, tr('settings.noResultsFor', { query: query.value.trim() })),
    el('p', {}, tr('settings.noResultsHint')), prefButton(tr('settings.clearSearch'), () => { shell.go(current); query.focus(); }));
  function search(): void {
    if (!searching()) { shell.go(current); return; }
    clear.hidden = false;
    const results = pages.map((page) => ({ page, found: findSettings(page.name, page.settings(), query.value) })).filter(({ found }) => found.length > 0);
    const card = (found: Found<SettingSpec>[]): HTMLElement => prefCard(found.map(({ item, range }) => drawSetting(item, range)));
    draw({ title: tr('settings.searchTitle'), body: results.length ? results.flatMap(({ page, found }) => [openPage(page), card(found)]) : [nothing()] });
    body.scrollTop = 0;
    counts = new Map(results.map(({ page, found }) => [page.id, found.length]));
    paintList();
  }
  query.addEventListener('input', search);
  clear.addEventListener('click', () => { shell.go(current); query.focus(); });

  // ---------- open and close ----------
  function close(): void {
    closePicker();
    overlay.remove();
    document.removeEventListener('keydown', onKey, true);
    closed();
    focusBack();
  }
  function onKey(e: KeyboardEvent): void {
    if (covered() || [...document.querySelectorAll('.overlay')].pop() !== overlay) return;
    if (e.key === 'Tab') keepTabInside(box, e);
    if (e.key !== 'Escape') return;
    e.preventDefault();
    e.stopPropagation();
    if (searching()) shell.go(current); else close();
  }
  overlay.addEventListener('mousedown', (e) => { if (e.target === overlay) close(); });
  document.addEventListener('keydown', onKey, true);
  document.body.append(overlay);
  watch(box, paintList);
  fitSettingsInk(box);
  box.focus({ preventScroll: true });
  return { ...shell, fitColors: () => fitSettingsInk(box) };
}

/** `open` shows a page (the first one by default), also in the window that is already open */
export function createSettingsWindow(options: SettingsWindowOptions): { open: (id?: string) => void; fitColors: () => void } {
  let shown: OpenWindow | null = null;
  return {
    open(id = '') {
      shown ??= buildWindow(options, () => { shown = null; });
      shown.go(id);
    },
    fitColors: () => shown?.fitColors(),
  };
}
