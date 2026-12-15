// The «ویژگی‌های فایل» box above the page: front matter as an editable key/value table.
import { el, fa, ICON, toast } from './ui.js';
import { t as tr, langDir } from './i18n.js';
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

const isLocked = (box: HTMLElement): boolean => box.closest('.pane.locked') != null;

/** A plain-text cell that commits on Enter or leaving it, and reverts on Escape */
function editableCell(cell: HTMLTableCellElement, commit: (text: string) => void, cancel?: () => void) {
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
  cell.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); cell.blur(); return; }
    if (e.key !== 'Escape') return;
    e.preventDefault();
    e.stopPropagation();
    cancelled = true;
    cell.textContent = before;
    cell.blur();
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
  toast(tr('editor.frontMatter.invalidKey'), 4000, null, 'warn');
}

function entryRow(frontMatter: string, entry: FrontMatterEntry, index: number, onChange: FrontMatterChange): HTMLTableRowElement {
  const row = el('tr');
  const key = row.insertCell();
  key.className = 'fm-key';
  key.textContent = entry.key;
  const value = row.insertCell();
  value.className = 'fm-value';
  value.dir = 'auto';
  value.textContent = entry.value;
  if (entry.editable) {
    editableCell(key, (text) => {
      if (!isValidFrontMatterKey(text)) { key.textContent = entry.key; warnBadKey(); return; }
      onChange(editFrontMatterEntry(frontMatter, index, { key: text }));
    });
    editableCell(value, (text) => onChange(editFrontMatterEntry(frontMatter, index, { value: text })));
  } else {
    row.classList.add('fm-readonly');
    value.title = tr('editor.frontMatter.sourceOnly');
  }
  const tools = row.insertCell();
  tools.className = 'fm-tools';
  tools.append(el('button', {
    class: 'fm-remove', type: 'button', html: ICON.trash, 'aria-label': tr('editor.frontMatter.remove'), title: tr('editor.frontMatter.remove'),
    onclick: () => onChange(removeFrontMatterEntry(frontMatter, index)),
  }));
  return row;
}

function addRow(table: HTMLTableElement, frontMatter: string, count: number, onChange: FrontMatterChange) {
  if (table.querySelector('.fm-new')) return;
  const row = table.insertRow();
  row.className = 'fm-new';
  const key = row.insertCell();
  key.className = 'fm-key';
  keyPlaceholder(key);
  row.insertCell().className = 'fm-value';
  row.insertCell().className = 'fm-tools';
  editableCell(key, (text) => {
    if (!isValidFrontMatterKey(text)) { row.remove(); warnBadKey(); return; }
    onChange(addFrontMatterEntry(frontMatter, text), { index: count, cell: 'value' });
  }, () => row.remove());
  key.focus();
}

/** Draw the properties box; edits hand the new front matter text to `onChange` */
export function frontMatterBox(frontMatter: string, onChange: FrontMatterChange, focus?: FrontMatterFocus): HTMLDetailsElement {
  const entries = frontMatterEntries(frontMatter);
  const table = el('table', { dir: 'ltr' });
  entries.forEach((entry, i) => table.append(entryRow(frontMatter, entry, i, onChange)));
  const add = el('button', { class: 'fm-add', type: 'button', onclick: () => addRow(table, frontMatter, entries.length, onChange) },
    el('span', { class: 'ic', html: ICON.plus }), tr('editor.frontMatter.add'));
  const box = el('details', { class: 'fm-box' },
    el('summary', { title: tr('editor.frontMatter.tip') }, `${tr('editor.frontMatter.title')} · ${fa(entries.length)}`), table, add);
  if (focus) {
    const cell = table.rows[focus.index]?.cells[focus.cell === 'key' ? 0 : 1];
    if (cell) requestAnimationFrame(() => cell.focus());
  }
  return box;
}
