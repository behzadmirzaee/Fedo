// The «ویژگی‌های فایل» box above the page: front matter as an editable key/value table.
import { toast } from './toast.js';
import { shortcutText } from './mac-keys.js';
import { el, fa, ICON } from './ui.js';
import { t as tr, langDir } from './i18n.js';
import { orderText } from './ltr-isolate.js';
import { dirOfText } from './text-direction.js';
import {
  frontMatterEntries, editFrontMatterEntry, addFrontMatterEntry, removeFrontMatterEntry, isValidFrontMatterKey,
  type FrontMatterEntry,
} from './front-matter.js';

type Cell = 'key' | 'value';

/** Where the caret goes after the box is drawn again */
export interface FrontMatterFocus {
  readonly index: number;
  readonly cell: Cell;
}

export type FrontMatterChange = (frontMatter: string, focus?: FrontMatterFocus) => void;

/** What the box asks of the editor it sits on */
export interface FrontMatterHost {
  readonly change: FrontMatterChange;
  /** Enter or Escape finished an edit: give the caret back to the page, so Ctrl+Z works there */
  readonly done: () => void;
  /** Ctrl+Z / Ctrl+Y in a cell with nothing typed yet steps the editor's history */
  readonly history: (redo: boolean) => void;
}

const historyKey = (e: KeyboardEvent): 'undo' | 'redo' | null => {
  if (!(e.ctrlKey || e.metaKey) || e.altKey) return null;
  const key = e.key.toLowerCase();
  if (key === 'y' || (key === 'z' && e.shiftKey)) return 'redo';
  return key === 'z' ? 'undo' : null;
};

const isLocked = (box: HTMLElement): boolean => box.closest('.pane.locked') != null;

/** A plain-text cell that commits on Enter or leaving it, and reverts on Escape */
function editableCell(cell: HTMLTableCellElement, host: FrontMatterHost, commit: (text: string) => void, cancel?: () => void) {
  cell.contentEditable = 'plaintext-only';
  cell.spellcheck = false;
  let before = '';
  let cancelled = false;
  cell.addEventListener('focus', () => {
    const box = cell.closest<HTMLElement>('.fm-box');
    if (box && isLocked(box)) { cell.blur(); return; }
    before = cell.textContent;
    cancelled = false;
  });
  cell.addEventListener('input', () => { cell.dir = dirOfText(cell.textContent) ?? 'auto'; });
  cell.addEventListener('keydown', (e) => {
    const step = historyKey(e);
    if (step && cell.textContent === before) { e.preventDefault(); host.history(step === 'redo'); return; }
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); cell.blur(); host.done(); return; }
    if (e.key !== 'Escape') return;
    e.preventDefault();
    e.stopPropagation();
    cancelled = true;
    cell.textContent = before;
    cell.blur();
    host.done();
  });
  cell.addEventListener('blur', () => {
    if (cancelled) { cancel?.(); return; }
    const text = cell.textContent.trim();
    if (text === before.trim()) { cell.textContent = before; cancel?.(); return; }
    commit(text);
  });
}

function keyPlaceholder(cell: HTMLTableCellElement) {
  cell.dataset.placeholder = tr('editor.frontMatter.keyPlaceholder');
  cell.dataset.phDir = langDir();
}

function warnBadKey() {
  toast(tr('editor.frontMatter.invalidKey'), 'warn');
}

function entryRow(frontMatter: string, entry: FrontMatterEntry, index: number, host: FrontMatterHost): HTMLTableRowElement {
  const row = el('tr');
  const key = row.insertCell();
  key.className = 'fm-key';
  key.textContent = entry.key;
  orderText(key);
  const value = row.insertCell();
  value.className = 'fm-value';
  value.textContent = entry.value;
  orderText(value);
  if (entry.editable) {
    editableCell(key, host, (text) => {
      if (!isValidFrontMatterKey(text)) { key.textContent = entry.key; warnBadKey(); return; }
      host.change(editFrontMatterEntry(frontMatter, index, { key: text }));
    });
    editableCell(value, host, (text) => host.change(editFrontMatterEntry(frontMatter, index, { value: text })));
  } else {
    row.classList.add('fm-readonly');
    value.title = tr('editor.frontMatter.sourceOnly', { key: shortcutText('Ctrl+/') });
  }
  const tools = row.insertCell();
  tools.className = 'fm-tools';
  tools.append(el('button', {
    class: 'fm-remove', type: 'button', html: ICON.trash, 'aria-label': tr('editor.frontMatter.remove'), title: tr('editor.frontMatter.remove'),
    onclick: () => { host.change(removeFrontMatterEntry(frontMatter, index)); host.done(); },
  }));
  return row;
}

function addRow(table: HTMLTableElement, frontMatter: string, count: number, host: FrontMatterHost) {
  if (table.querySelector('.fm-new')) return;
  const row = table.insertRow();
  row.className = 'fm-new';
  const key = row.insertCell();
  key.className = 'fm-key';
  key.dir = 'auto';
  keyPlaceholder(key);
  row.insertCell().className = 'fm-value';
  row.insertCell().className = 'fm-tools';
  editableCell(key, host, (text) => {
    if (!isValidFrontMatterKey(text)) { row.remove(); warnBadKey(); return; }
    host.change(addFrontMatterEntry(frontMatter, text), { index: count, cell: 'value' });
  }, () => row.remove());
  key.focus();
}

/** Draw the properties box; edits hand the new front matter text to `host.change` */
export function frontMatterBox(frontMatter: string, host: FrontMatterHost, focus?: FrontMatterFocus): HTMLDetailsElement {
  const entries = frontMatterEntries(frontMatter);
  const table = el('table', { dir: 'ltr' });
  entries.forEach((entry, i) => table.append(entryRow(frontMatter, entry, i, host)));
  const add = el('button', { class: 'fm-add', type: 'button', onclick: () => addRow(table, frontMatter, entries.length, host) },
    el('span', { class: 'ic', html: ICON.plus }), tr('editor.frontMatter.add'));
  const box = el('details', { class: 'fm-box' },
    el('summary', { title: tr('editor.frontMatter.tip') }, `${tr('editor.frontMatter.title')} · ${fa(entries.length)}`), table, add);
  if (focus) {
    const cell = table.rows[focus.index]?.cells[focus.cell === 'key' ? 0 : 1];
    if (cell) requestAnimationFrame(() => cell.focus());
  }
  return box;
}
