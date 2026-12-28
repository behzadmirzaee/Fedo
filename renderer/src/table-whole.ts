// Whole-table selection (#74, #70): the block handle selects the table; it then shows as every cell selected,
// with a ring around the table and a small bar above it to align all columns, copy or delete it.
// The same module closes a row or column toolbar once that row or column is no longer selected.
import { NodeSelection, type Selection } from '@milkdown/kit/prose/state';
import { CellSelection, TableMap } from '@milkdown/kit/prose/tables';
import type { EditorView } from '@milkdown/kit/prose/view';
import { ROOM_ICON } from './block-room-icons.js';
import { el, ICON } from './ui.js';
import { t as tr } from './i18n.js';
import { zoomOf } from './zoom.js';

/** Column alignments, in the order the bar shows them (left, centre, right, as on paper). */
export const TABLE_ALIGNS = ['left', 'center', 'right'] as const;
export type TableAlign = (typeof TABLE_ALIGNS)[number];

/** What the bar does for the tab it belongs to. */
export interface WholeTableActions {
  align: (a: TableAlign) => void;
  copy: () => void;
  /** the menu of the table's width, under `button` */
  room: (block: HTMLElement, button: HTMLElement) => void;
  remove: () => void;
  locked: () => boolean;
}

const ALIGN_ICON: Record<TableAlign, string> = {
  left: 'M4 6h16M4 10h10M4 14h16M4 18h10',
  center: 'M4 6h16M7 10h10M4 14h16M7 18h10',
  right: 'M4 6h16M10 10h10M4 14h16M10 18h10',
};
const ALIGN_LABEL: Record<TableAlign, string> = { left: 'context.table.alignLeft', center: 'context.table.alignCenter', right: 'context.table.alignRight' };
const icon = (d: string) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"></path></svg>`;

let bar: HTMLElement | null = null;
let barFor: HTMLElement | null = null;

/** the table can get wider or narrower under its bar */
const resized = new ResizeObserver(() => { placeBar(); });

function hideBar(): void {
  resized.disconnect();
  if (bar) bar.remove();
  bar = null;
  barFor = null;
}

function placeBar(): void {
  if (!bar || !barFor) return;
  if (!barFor.isConnected) { hideBar(); return; }
  const { nvRoom } = barFor.dataset;
  if (nvRoom) bar.dataset.nvRoom = nvRoom; else delete bar.dataset.nvRoom;
  const r = barFor.getBoundingClientRect();
  const w = bar.offsetWidth;
  const rtl = getComputedStyle(barFor).direction === 'rtl';
  const left = rtl ? r.right - w : r.left;
  bar.style.left = `${String(Math.round(Math.min(Math.max(8, left), innerWidth - w - 8)))}px`;
  bar.style.top = `${String(Math.round(Math.max(8, r.top - bar.offsetHeight - 10)))}px`;
  bar.hidden = r.bottom < 0 || r.top > innerHeight;
}
addEventListener('scroll', placeBar, true);
addEventListener('resize', placeBar);

function toolButton(label: string, svg: string, run: () => void, cls = ''): HTMLElement {
  const b = el('button', { type: 'button', class: 'wt-b ' + cls, title: label, 'aria-label': label, html: svg });
  b.addEventListener('mousedown', (e: MouseEvent) => { e.preventDefault(); });
  b.addEventListener('click', run);
  return b;
}

function buildBar(actions: WholeTableActions, block: HTMLElement, current: string | null): HTMLElement {
  const room = toolButton(tr('block.room'), ROOM_ICON, () => { actions.room(block, room); }, 'wt-room');
  const aligns = el('span', { class: 'wt-align', role: 'group', 'aria-label': tr('context.table.alignCol') });
  for (const a of TABLE_ALIGNS) {
    const b = toolButton(tr(ALIGN_LABEL[a]), icon(ALIGN_ICON[a]), () => {
      actions.align(a);
      aligns.querySelectorAll('button').forEach((x) => { x.classList.toggle('on', x === b); });
    }, current === a ? 'on' : '');
    aligns.append(b);
  }
  return el('div', { class: 'whole-table-bar', role: 'toolbar', 'aria-label': tr('context.table.wholeTable') },
    el('span', { class: 'wt-lb' }, tr('context.table.wholeTable')),
    aligns,
    el('span', { class: 'wt-sep', 'aria-hidden': 'true' }),
    room,
    toolButton(tr('context.table.copyMarkdown'), ICON.copy, actions.copy),
    toolButton(tr('context.table.deleteTable'), ICON.trash, actions.remove, 'danger'));
}

/** The table block of a position inside a table, or null. */
function tableBlockAt(view: EditorView, pos: number): HTMLElement | null {
  try {
    const { node } = view.domAtPos(pos);
    const elem = node instanceof HTMLElement ? node : node.parentElement;
    return elem ? elem.closest<HTMLElement>('.milkdown-table-block') : null;
  } catch { return null; }
}

/** Every cell of the table selected: the selection's rows and columns both cover it. */
function isWholeTable(sel: Selection): sel is CellSelection {
  return sel instanceof CellSelection && sel.isRowSelection() && sel.isColSelection();
}

/** One alignment shared by every cell, or null when the columns differ. */
function sharedAlign(sel: CellSelection): string | null {
  const seen = new Set<string>();
  sel.forEachCell((cell) => { const a: unknown = cell.attrs.alignment; seen.add(typeof a === 'string' && a ? a : 'none'); });
  if (seen.has('none')) return null;
  return seen.size === 1 ? [...seen][0] ?? null : null;
}

/** A selected table (from the block handle) becomes all of its cells selected, which the user can see. */
function cellsForTableNode(view: EditorView): boolean {
  const sel = view.state.selection;
  if (!(sel instanceof NodeSelection) || sel.node.type.name !== 'table') return false;
  const map = TableMap.get(sel.node);
  const start = sel.from + 1;
  const first = map.map[0];
  const last = map.map[map.map.length - 1];
  if (first == null || last == null) return false;
  const cells = CellSelection.create(view.state.doc, start + first, start + last);
  view.dispatch(view.state.tr.setSelection(cells));
  return true;
}

/**
 * Each table says which way it runs and whether that differs from the interface: the column tools then
 * point where the column really moves, with the left arrow on the left.
 */
function markDirections(root: HTMLElement): void {
  const ui = document.documentElement.dir === 'rtl' ? 'rtl' : 'ltr';
  root.querySelectorAll<HTMLElement>('.milkdown-table-block').forEach((b) => {
    const table = b.querySelector('table.children');
    const dir = table && getComputedStyle(table).direction === 'rtl' ? 'rtl' : 'ltr';
    b.dataset.nvTdir = dir;
    b.dataset.nvSwap = dir === ui ? '0' : '1';
  });
}

/** Close a row or column toolbar whose row or column is no longer the selection. */
function closeStaleGroups(root: HTMLElement, sel: Selection): void {
  const row = sel instanceof CellSelection && sel.isRowSelection() && !sel.isColSelection();
  const col = sel instanceof CellSelection && sel.isColSelection() && !sel.isRowSelection();
  root.querySelectorAll<HTMLElement>('.milkdown-table-block .cell-handle').forEach((h) => {
    const group = h.querySelector<HTMLElement>('.button-group');
    if (group?.dataset.show !== 'true') return;
    const keep = h.dataset.role === 'row-drag-handle' ? row : col;
    if (keep) return;
    group.dataset.show = 'false';
    h.dataset.show = 'false';
  });
}

const PANE_GAP = 8;
/** The toolbar is centred on its column; beside the page's edge it moves in, so none of it is cut off. */
function keepColumnBarInside(root: HTMLElement): void {
  const pane = root.getBoundingClientRect();
  root.querySelectorAll<HTMLElement>('[data-role="col-drag-handle"] .button-group[data-show="true"]').forEach((bar) => {
    bar.style.translate = '';
    const box = bar.getBoundingClientRect();
    const by = Math.max(pane.left + PANE_GAP - box.left, 0) + Math.min(pane.right - PANE_GAP - box.right, 0);
    if (by) bar.style.translate = `${String(Math.round(by / zoomOf(bar)))}px 0`;
  });
}

/** The column toolbar marks the selected column's alignment, as the table bar does for the whole table. */
function markColumnAlign(view: EditorView, root: HTMLElement, sel: Selection): void {
  if (!(sel instanceof CellSelection) || !sel.isColSelection() || sel.isRowSelection()) return;
  const block = tableBlockAt(view, sel.$anchorCell.pos + 1) ?? root;
  paintColumnAlign(block, sharedAlign(sel));
}

/** Mark `align` (or nothing, for null) in the column toolbar of `block`. */
export function paintColumnAlign(block: HTMLElement, align: string | null): void {
  block.querySelectorAll<HTMLElement>('[data-role="col-drag-handle"] .nv-align button').forEach((b) => {
    const on = align != null && b.dataset.nv === 'align-' + align;
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', String(on));
  });
}

/**
 * Call after every selection change in `root`'s editor. Keeps the table toolbars in step with the selection:
 * stale row and column bars close, and a whole selected table gets its ring and bar.
 */
export function syncTableTools(view: EditorView, root: HTMLElement, actions: WholeTableActions): void {
  if (cellsForTableNode(view)) return;
  markDirections(root);
  const sel = view.state.selection;
  closeStaleGroups(root, sel);
  markColumnAlign(view, root, sel);
  keepColumnBarInside(root);
  const whole = isWholeTable(sel) ? sel : null;
  const block = whole ? tableBlockAt(view, whole.$anchorCell.pos + 1) : null;
  root.querySelectorAll('.milkdown-table-block.nv-whole').forEach((b) => { if (b !== block) b.classList.remove('nv-whole'); });
  if (!whole || !block || actions.locked()) { hideBar(); return; }
  block.classList.add('nv-whole');
  if (barFor === block && bar) { placeBar(); return; }
  hideBar();
  bar = buildBar(actions, block, sharedAlign(whole));
  barFor = block;
  resized.observe(block);
  document.body.append(bar);
  placeBar();
}

/** Hide the bar, e.g. when the tab changes. */
export function hideWholeTableBar(): void {
  hideBar();
}
