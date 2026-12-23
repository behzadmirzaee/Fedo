// The list behind a document's name in split view: pick which open document this side shows.
import { t as tr } from './i18n.js';
import { markedName } from './marked-text.js';
import { ICON, closeMenu, el } from './ui.js';

const SEARCH_FROM = 8;

export interface SwitcherDoc {
  title: string;
  dir: string;
  state: 'here' | 'other-side' | 'open';
  pick: () => void;
}
interface SwitcherOptions {
  docs: readonly SwitcherDoc[];
  openFile: () => void;
  newDoc: () => void;
}

function row(icon: string, label: HTMLElement, run: () => void, end: HTMLElement | null = null): HTMLElement {
  const node = el('button', { type: 'button', class: 'mi', role: 'menuitem' }, el('span', { class: 'ic', html: icon }), label, end);
  node.addEventListener('click', () => { closeMenu(); run(); });
  return node;
}

function docRow(doc: SwitcherDoc): HTMLElement {
  const end = doc.state === 'here' ? el('span', { class: 'tick', html: ICON.check })
    : doc.state === 'other-side' ? el('span', { class: 'mtag' }, tr('split.otherSide')) : null;
  const node = row(ICON.page, el('span', { class: 'lb', dir: doc.dir }, markedName(doc.title)), doc.pick, end);
  if (doc.state === 'here') { node.classList.add('here'); node.setAttribute('aria-current', 'true'); }
  return node;
}

function stepFocus(panel: HTMLElement, step: 1 | -1): void {
  const stops = [...panel.querySelectorAll<HTMLElement>('input, .mi')];
  const at = stops.findIndex((n) => n === document.activeElement);
  stops[(at + step + stops.length) % stops.length]?.focus();
}

/** The panel's content, for a menu item of kind `panel`. */
export function docSwitcher({ docs, openFile, newDoc }: SwitcherOptions): HTMLElement {
  const list = el('div', { class: 'ds-list' });
  const fill = (query: string): void => {
    const hits = docs.filter((d) => d.title.toLowerCase().includes(query.trim().toLowerCase()));
    list.replaceChildren(...(hits.length ? hits.map(docRow) : [el('div', { class: 'mh' }, tr('editor.code.noResult'))]));
  };
  fill('');
  const search = el('input', { type: 'text', placeholder: tr('split.searchTabs'), 'aria-label': tr('split.searchTabs'), spellcheck: 'false' });
  search.addEventListener('input', () => { fill(search.value); });
  const searchable = docs.length >= SEARCH_FROM;
  const panel = el('div', { class: 'ds-panel' },
    searchable ? el('label', { class: 'ds-search' }, el('span', { html: ICON.search }), search) : el('div', { class: 'mh' }, tr('split.openTabs')),
    list, el('div', { class: 'sep' }),
    row(ICON.folder, el('span', { class: 'lb' }, tr('split.openFile')), openFile),
    row(ICON.plus, el('span', { class: 'lb' }, tr('menu.file.newTab')), newDoc));
  panel.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') stepFocus(panel, e.key === 'ArrowDown' ? 1 : -1);
    else if (e.key === 'Enter' && e.target === search) list.querySelector<HTMLElement>('.mi')?.click();
    else return;
    e.preventDefault();
    e.stopPropagation();
  });
  setTimeout(() => { (searchable ? search : list.querySelector<HTMLElement>('.here'))?.focus({ preventScroll: true }); }, 0);
  return panel;
}
