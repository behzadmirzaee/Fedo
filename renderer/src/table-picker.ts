// Picks a new table's size on a grid of squares, with the mouse or the arrow keys.
import { langDir, t as tr } from './i18n.js';
import { placeSlashMenu } from './slash-placement.js';
import { el, fa } from './ui.js';

export interface TableSize { cols: number; rows: number }

const START: TableSize = { cols: 3, rows: 3 };
const MAX = 10;
const VIEW_ROWS = 6;
const VIEW_COLS = 8;
const VIEW_COLS_NARROW = 6;

interface Picker { node: HTMLElement; move: (dCols: number, dRows: number) => void; size: () => TableSize }

const key = (name: string, label: string): HTMLElement => el('span', {}, el('kbd', { dir: 'ltr' }, name), label);

/** The first row of the grid is the table's header, and is counted in the number of rows. */
export function tablePicker(pick: (size: TableSize) => void, { narrow = false, keys = true } = {}): Picker {
  let size = { ...START };
  let shown = { cols: narrow ? VIEW_COLS_NARROW : VIEW_COLS, rows: VIEW_ROWS };
  const count = el('span', { class: 'tp-n', 'aria-live': 'polite' });
  const grid = el('div', { class: 'tp-grid' });
  const node = el('div', { class: 'nv-table-pick', role: 'dialog', 'aria-label': tr('editor.table.size'), dir: langDir() },
    el('div', { class: 'tp-head' }, el('b', {}, tr('editor.table.size')), count), grid,
    keys ? el('div', { class: 'tp-foot cb-keys' }, key('Enter', tr('editor.table.insert')), key('Esc', tr('common.cancel'))) : null);

  const paint = (): void => {
    const grown = { cols: Math.min(MAX, Math.max(shown.cols, size.cols + 1)), rows: Math.min(MAX, Math.max(shown.rows, size.rows + 1)) };
    if (grown.cols !== shown.cols || grown.rows !== shown.rows || !grid.childElementCount) {
      shown = grown;
      grid.style.setProperty('--cols', String(shown.cols));
      grid.replaceChildren(...Array.from({ length: shown.cols * shown.rows }, (_, i) => el('i', { 'data-c': i % shown.cols + 1, 'data-r': Math.floor(i / shown.cols) + 1 })));
    }
    for (const sq of grid.querySelectorAll<HTMLElement>('i')) {
      sq.classList.toggle('on', Number(sq.dataset.c) <= size.cols && Number(sq.dataset.r) <= size.rows);
      sq.classList.toggle('hd', sq.dataset.r === '1');
    }
    count.textContent = tr('editor.table.sizeCount', { c: fa(size.cols), r: fa(size.rows) });
  };
  const at = (e: Event): TableSize | null => {
    const sq = e.target instanceof HTMLElement ? e.target.closest<HTMLElement>('i[data-c]') : null;
    return sq ? { cols: Number(sq.dataset.c), rows: Number(sq.dataset.r) } : null;
  };
  grid.addEventListener('pointermove', (e) => {
    const next = at(e);
    if (!next || (next.cols === size.cols && next.rows === size.rows)) return;
    size = next;
    paint();
  });
  grid.addEventListener('click', (e) => { const next = at(e); if (next) pick(next); });
  node.addEventListener('pointerdown', (e) => { e.preventDefault(); }); // keep the caret in the document
  paint();
  return {
    node,
    size: () => size,
    move: (dCols, dRows) => {
      const fit = (n: number): number => Math.max(1, Math.min(MAX, n));
      size = { cols: fit(size.cols + dCols), rows: fit(size.rows + dRows) };
      paint();
    },
  };
}

let closeOpen: (() => void) | null = null;

/** Opens the picker at the caret. Escape, a click elsewhere or typing on closes it and changes nothing. */
export function openTablePicker(caret: { left: number; right: number; top: number; bottom: number }, pick: (size: TableSize) => void, narrow = false): void {
  closeOpen?.();
  const close = (): void => {
    if (closeOpen !== close) return;
    closeOpen = null;
    document.removeEventListener('keydown', onKey, true);
    document.removeEventListener('pointerdown', outside, true);
    document.removeEventListener('wheel', close, true);
    window.removeEventListener('blur', close);
    picker.node.remove();
  };
  const choose = (size: TableSize): void => { close(); pick(size); };
  const picker = tablePicker(choose, { narrow });
  picker.node.classList.add('floating');
  const outside = (e: Event): void => { if (e.target instanceof Node && !picker.node.contains(e.target)) close(); };
  const more = langDir() === 'rtl' ? 'ArrowLeft' : 'ArrowRight';
  const onKey = (e: KeyboardEvent): void => {
    if (['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) return;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') picker.move(e.key === more ? 1 : -1, 0);
    else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') picker.move(0, e.key === 'ArrowDown' ? 1 : -1);
    else if (e.key === 'Enter') choose(picker.size());
    else {
      close();
      if (e.key !== 'Escape') return;
    }
    e.preventDefault();
    e.stopPropagation();
  };
  closeOpen = close;
  document.body.append(picker.node);
  placeSlashMenu(picker.node, caret);
  document.addEventListener('keydown', onKey, true);
  document.addEventListener('pointerdown', outside, true);
  document.addEventListener('wheel', close, { capture: true, passive: true });
  window.addEventListener('blur', close);
}
