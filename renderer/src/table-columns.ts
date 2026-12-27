// Table column widths (#54): sized from their content, changed by dragging the border between two headers.
// Only the view changes, never the document. A dragged width is remembered for its document until Fedo closes.
import { Plugin, PluginKey } from '@milkdown/kit/prose/state';
import { CellSelection, TableMap } from '@milkdown/kit/prose/tables';
import { $prose } from '@milkdown/kit/utils';
import type { MilkdownPlugin } from '@milkdown/kit/ctx';
import type { Node } from '@milkdown/kit/prose/model';
import type { EditorState } from '@milkdown/kit/prose/state';
import type { EditorView } from '@milkdown/kit/prose/view';
import { autoWidths, dragWidths, DRAG_MIN, isShort, readableWidth, refitWidths, type ColumnNeed } from './column-widths.js';
import { closestFrom } from './dom.js';
import { t as tr } from './i18n.js';
import { sideFade } from './side-fade.js';
import { tableNeed } from './smart-width.js';
import { smartTextSize, widen } from './wide-blocks.js';
import { zoomOf } from './zoom.js';

/** the button in the column tools that gives a dragged column its automatic width back */
export const AUTO_WIDTH_TOOL = 'nv_col_auto';

/** widths set by hand, and the room they were set in */
interface HandWidths { widths: number[]; room: number; columns: number[] }

interface SizedTable {
  node: Node;
  /** the cell being written in when the table was last measured */
  cell: string;
  needs: ColumnNeed[];
  widths: number[];
  room: number;
  hand: HandWidths | null;
  stopFade: (() => void) | null;
}

/** the tray's own padding, left and right of the columns */
const TRAY = 8;
const GRAB = 5;
const SETTLE = 40;
/** a column with nothing under its header yet gets room to write in */
const NEW_COLUMN = 128;
/** a cell this close to full gets more room before the next letter would wrap */
const ALMOST_FULL = 18;
/** the top of a border belongs to the «+» that adds a column */
const ADD_ZONE = 10;

const remembered = new Map<string, Map<string, HandWidths>>();
const sizers = new Set<TableSizer>();

const columnCount = (table: Node): number => TableMap.get(table).width;
const headerKey = (table: Node): string => {
  const names: string[] = [];
  table.firstChild?.forEach((cell) => { names.push(cell.textContent); });
  return JSON.stringify(names);
};

/** table, row and column of the caret, as text that can be compared */
function caretCell(state: EditorState): string {
  const { $from } = state.selection;
  for (let d = $from.depth; d > 1; d--) {
    if ($from.node(d - 1).type.name === 'table') continue;
    if ($from.node(d - 2).type.name === 'table') return [$from.before(d - 2), $from.index(d - 2), $from.index(d - 1)].join(':');
  }
  return '';
}

class TableSizer {
  private readonly tables = new WeakMap<HTMLElement, SizedTable>();
  private readonly watch = new ResizeObserver(() => { this.sync(); });
  private readonly watched = new WeakSet<Element>();
  private readonly grip = document.createElement('div');
  private hover: { block: HTMLElement; column: number } | null = null;
  private dragging = false;

  constructor(private readonly view: EditorView, private readonly docId: () => string) {
    this.grip.className = 'nv-col-grip';
    this.grip.contentEditable = 'false';
    this.grip.setAttribute('aria-hidden', 'true');
    this.grip.addEventListener('pointerdown', this.startDrag);
    this.grip.addEventListener('mousedown', (e) => { e.preventDefault(); e.stopPropagation(); });
    this.grip.addEventListener('dblclick', (e) => { e.preventDefault(); e.stopPropagation(); if (this.hover) this.resetColumn(this.hover.block, this.hover.column); });
    view.dom.addEventListener('pointermove', this.follow);
    view.dom.addEventListener('pointerleave', this.release);
    view.dom.addEventListener('nv-table-op', this.runTool);
    sizers.add(this);
    requestAnimationFrame(() => { this.sync(); });
    void document.fonts.ready.then(() => { this.remeasure(); });
  }

  destroy(): void {
    sizers.delete(this);
    this.watch.disconnect();
    this.grip.remove();
    this.view.dom.removeEventListener('pointermove', this.follow);
    this.view.dom.removeEventListener('pointerleave', this.release);
    this.view.dom.removeEventListener('nv-table-op', this.runTool);
  }

  get root(): HTMLElement { return this.view.dom; }

  sizings(): TableSizing[] {
    const list: TableSizing[] = [];
    this.eachTable((block) => {
      const sized = this.tables.get(block);
      list.push({ needs: sized?.needs ?? [], hand: sized?.hand ? sized.widths : null });
    });
    return list;
  }

  /** fonts or text size changed: every cell has another width */
  remeasure(): void {
    if (this.view.isDestroyed) return;
    this.eachTable((block, node) => { this.layout(block, node, true); });
  }

  /** Sizes the tables that changed. A cell being written in is measured once the caret leaves it, so columns don't jump. */
  sync(): void {
    if (this.view.isDestroyed || this.dragging) return;
    const cell = caretCell(this.view.state);
    this.eachTable((block, node, pos) => {
      // before the room is asked: a tab that loads behind another has none, and is sized once it is shown
      this.watchRoom(block);
      const known = this.tables.get(block);
      const room = this.roomOf(block);
      if (!room) return;
      const writing = known?.cell === cell && cell.startsWith(`${String(pos)}:`) && columnCount(known.node) === columnCount(node);
      if (known && known.room === room && known.node === node) return;
      if (known && known.room === room && writing) { this.growWhileWriting(block, known, node, cell); return; }
      this.layout(block, node, known?.node !== node);
    });
  }

  /** The cell being written in never wraps for want of a little room: its column grows with the text, and only grows. */
  private growWhileWriting(block: HTMLElement, sized: SizedTable, node: Node, cell: string): void {
    const [row = 0, column = 0] = cell.split(':').slice(1).map(Number);
    const need = sized.needs[column], width = sized.widths[column] ?? 0;
    const td = block.querySelectorAll('table.children tr')[row]?.children[column];
    if (!need || !(td instanceof HTMLElement) || (row > 0 && !isShort(need))) return;
    const cs = getComputedStyle(td);
    const inner = width - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    if (!isWrapped(td) && inner - textWidth(td) > ALMOST_FULL) return;
    const table = block.querySelector<HTMLTableElement>('table.children');
    if (!table) return;
    const needs = measureColumns(block, table, columnCount(node));
    const now = needs[column];
    if (!now) return;
    now.natural += ALMOST_FULL;
    now.header += row ? 0 : ALMOST_FULL;
    widenTable(block, needs);
    sized.room = this.roomOf(block);
    const widths = sized.hand ? changeWidth(sized.widths, { ...sized, needs }, column, readableWidth(now) - width) : autoWidths(needs, sized.room);
    if ((widths[column] ?? 0) <= width) return;
    sized.needs = needs;
    if (sized.hand) sized.hand.widths = widths;
    this.apply(block, sized, widths);
  }

  private eachTable(run: (block: HTMLElement, node: Node, pos: number) => void): void {
    this.view.state.doc.descendants((node, pos) => {
      if (node.type.name !== 'table') return !node.isTextblock;
      const block = this.view.nodeDOM(pos);
      if (block instanceof HTMLElement) run(block, node, pos);
      return false;
    });
  }

  private watchRoom(block: HTMLElement): void {
    const wrapper = block.querySelector('.table-wrapper');
    if (!wrapper || this.watched.has(wrapper)) return;
    this.watched.add(wrapper);
    this.watch.observe(wrapper);
  }

  private roomOf(block: HTMLElement): number {
    return Math.max(0, (block.querySelector('.table-wrapper')?.clientWidth ?? 0) - TRAY);
  }

  private layout(block: HTMLElement, node: Node, measure: boolean): void {
    const table = block.querySelector<HTMLTableElement>('table.children');
    if (!table || !this.roomOf(block)) return;
    const known = this.tables.get(block);
    const count = columnCount(node);
    const needs = known && !measure ? known.needs : measureColumns(block, table, count);
    widenTable(block, needs);
    const room = this.roomOf(block);
    let hand = known ? known.hand : this.recall(node);
    if (hand && hand.widths.length !== count) hand = null;
    const sized: SizedTable = { node, cell: caretCell(this.view.state), needs, room, hand, widths: [], stopFade: known?.stopFade ?? null };
    this.tables.set(block, sized);
    this.apply(block, sized, hand ? fitHand(hand, needs, room) : autoWidths(needs, room));
    this.remember(sized);
  }

  private apply(block: HTMLElement, sized: SizedTable, widths: number[]): void {
    const table = block.querySelector<HTMLTableElement>('table.children');
    const wrapper = block.querySelector<HTMLElement>('.table-wrapper');
    if (!table || !wrapper) return;
    sized.widths = widths;
    let cols = table.querySelector('colgroup');
    if (!cols) { cols = document.createElement('colgroup'); table.prepend(cols); }
    while (cols.children.length > widths.length) cols.lastElementChild?.remove();
    while (cols.children.length < widths.length) cols.append(document.createElement('col'));
    widths.forEach((w, i) => { const col = cols.children[i]; if (col instanceof HTMLElement) col.style.width = `${String(w)}px`; });
    const total = widths.reduce((a, b) => a + b, 0);
    const wide = total > sized.room + 1;
    table.style.width = wide ? `${String(total + TRAY)}px` : '';
    block.classList.toggle('nv-wide', wide);
    block.toggleAttribute('data-nv-hand', !!sized.hand);
    if (wide && !sized.stopFade) sized.stopFade = sideFade(wrapper);
    if (!wide && sized.stopFade) { sized.stopFade(); sized.stopFade = null; wrapper.classList.remove('fade-left', 'fade-right'); }
  }

  // ---- remembering

  private recall(node: Node): HandWidths | null {
    return remembered.get(this.docId())?.get(headerKey(node)) ?? null;
  }

  private remember(sized: SizedTable): void {
    const id = this.docId(), key = headerKey(sized.node);
    const saved = remembered.get(id);
    if (sized.hand) { if (saved) saved.set(key, sized.hand); else remembered.set(id, new Map([[key, sized.hand]])); }
    else saved?.delete(key);
  }

  // ---- the border between two headers

  private readonly follow = (e: PointerEvent): void => {
    if (this.dragging || closestFrom(e.target, '.nv-col-grip')) return;
    const th = closestFrom(e.target, 'th');
    const block = th && closestFrom(th, '.milkdown-table-block');
    const column = th && block ? borderAt(th, e.clientX, e.clientY) : null;
    if (!block || column === null || !this.tables.has(block)) { this.release(); return; }
    this.hover = { block, column };
    this.grip.title = tr('editor.table.resize');
    this.grip.dataset.column = String(column);
    // inside the part that watches the pointer, so going onto the grip isn't leaving the table
    const inside = block.querySelector('.table-wrapper')?.parentElement ?? block;
    if (this.grip.parentElement !== inside) inside.append(this.grip);
    this.grip.hidden = false;
    this.place();
    // the table block skips moves that come too fast, and a pointer that stops here would leave its «+» unshown
    const { clientX, clientY } = e;
    setTimeout(() => { if (!this.grip.hidden && !this.dragging) this.grip.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX, clientY })); }, SETTLE);
  };

  private readonly release = (): void => {
    if (this.dragging) return;
    this.hover = null;
    // hidden, not removed: taking it from under the pointer would read as leaving the table
    this.grip.hidden = true;
  };

  private place(): void {
    if (!this.hover) return;
    const table = this.hover.block.querySelector('table.children');
    const th = table?.querySelectorAll('tr:first-child > *')[this.hover.column];
    const parent = this.grip.offsetParent;
    if (!table || !th || !parent) return;
    const cell = th.getBoundingClientRect(), box = table.getBoundingClientRect(), base = parent.getBoundingClientRect();
    const zoom = zoomOf(table);
    const edge = getComputedStyle(table).direction === 'rtl' ? cell.left : cell.right;
    this.grip.style.left = `${String((edge - base.left) / zoom + parent.scrollLeft - GRAB)}px`;
    this.grip.style.top = `${String((box.top - base.top) / zoom + parent.scrollTop + ADD_ZONE)}px`;
    this.grip.style.height = `${String((cell.bottom - box.top) / zoom - ADD_ZONE)}px`;
    this.grip.style.setProperty('--add-zone', `${String(ADD_ZONE)}px`);
    this.grip.style.setProperty('--table-height', `${String(box.height / zoom)}px`);
  }

  private readonly startDrag = (e: PointerEvent): void => {
    const sized = this.hover && this.tables.get(this.hover.block);
    if (e.button !== 0 || !this.hover || !sized) return;
    e.preventDefault();
    e.stopPropagation();
    const { block, column } = this.hover;
    const from = sized.widths, startX = e.clientX;
    const zoom = zoomOf(block);
    const side = getComputedStyle(block.querySelector('table.children') ?? block).direction === 'rtl' ? -1 : 1;
    const move = (ev: PointerEvent): void => {
      const by = (ev.clientX - startX) * side / zoom;
      if (!this.dragging && Math.abs(by) < 2) return;
      this.dragging = true;
      this.grip.classList.add('on');
      const widths = changeWidth(from, sized, column, by);
      const columns = [...new Set([...(sized.hand?.columns ?? []), column])];
      sized.hand = { widths, room: sized.room, columns };
      this.apply(block, sized, widths);
      this.place();
    };
    const end = (): void => {
      this.grip.removeEventListener('pointermove', move);
      this.grip.removeEventListener('lostpointercapture', end);
      this.grip.classList.remove('on');
      if (this.dragging) this.remember(sized);
      this.dragging = false;
      this.sync();
    };
    this.grip.setPointerCapture(e.pointerId);
    this.grip.addEventListener('pointermove', move);
    this.grip.addEventListener('lostpointercapture', end);
  };

  // ---- back to automatic

  private resetColumn(block: HTMLElement, column: number): void {
    const sized = this.tables.get(block);
    if (!sized?.hand) return;
    const auto = autoWidths(sized.needs, sized.room);
    const columns = sized.hand.columns.filter((c) => c !== column);
    const back = changeWidth(sized.widths, sized, column, (auto[column] ?? 0) - (sized.widths[column] ?? 0));
    sized.hand = columns.length ? { widths: back, room: sized.room, columns } : null;
    this.apply(block, sized, sized.hand ? back : auto);
    this.remember(sized);
    this.place();
  }

  private readonly runTool = (e: Event): void => {
    if (!(e instanceof CustomEvent) || e.detail !== AUTO_WIDTH_TOOL) return;
    const block = closestFrom(e.target, '.milkdown-table-block');
    const sel = this.view.state.selection;
    if (!block || !(sel instanceof CellSelection)) return;
    // the button follows the whole table: a column that wasn't dragged itself gives the others back too
    const column = sel.$headCell.index();
    const hand = this.tables.get(block)?.hand;
    if (!hand) return;
    if (hand.columns.includes(column)) this.resetColumn(block, column);
    else for (const c of hand.columns) this.resetColumn(block, c);
  };
}

const widenTable = (block: HTMLElement, needs: readonly ColumnNeed[]): void => { widen(block, tableNeed(needs, smartTextSize() ?? 0)); };

/** One column gets wider or narrower. A table that scrolls has no width to keep, so there the others stay as they are. */
function changeWidth(from: readonly number[], sized: SizedTable, column: number, by: number): number[] {
  const total = from.reduce((a, b) => a + b, 0);
  if (total <= sized.room + 1) return dragWidths(from, sized.needs.map(readableWidth), column, by);
  return from.map((w, i) => (i === column ? Math.round(Math.max(w + by, DRAG_MIN, sized.room - (total - w))) : w));
}

const fitHand = (hand: HandWidths, needs: readonly ColumnNeed[], room: number): number[] => {
  const total = hand.widths.reduce((a, b) => a + b, 0);
  // a table wider than the page keeps its widths; the others keep filling it
  return total > hand.room + 1 || hand.room === room ? hand.widths : refitWidths(hand.widths, needs.map(readableWidth), room);
};

/** the column whose far border is under the pointer in the header row, or null */
function borderAt(th: Element, x: number, y: number): number | null {
  const cells = [...(th.parentElement?.children ?? [])];
  const at = cells.indexOf(th);
  const box = th.getBoundingClientRect();
  const zoom = zoomOf(th);
  if (y - box.top < ADD_ZONE * zoom) return null;
  const rtl = getComputedStyle(th.closest('table') ?? th).direction === 'rtl';
  const toStart = Math.abs(x - (rtl ? box.right : box.left)), toEnd = Math.abs(x - (rtl ? box.left : box.right));
  if (toEnd <= GRAB * zoom && at < cells.length - 1) return at;
  if (toStart <= GRAB * zoom && at > 0) return at - 1;
  return null;
}

/** how wide the text itself is, without the block it fills */
function textWidth(el: HTMLElement): number {
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  let left = Infinity, right = -Infinity;
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const range = document.createRange();
    range.selectNodeContents(n);
    const box = range.getBoundingClientRect();
    if (!box.width) continue;
    left = Math.min(left, box.left);
    right = Math.max(right, box.right);
  }
  return Math.max(0, right - left) / zoomOf(el);
}

/** true when a paragraph of the cell runs over more than one line */
const isWrapped = (cell: HTMLElement): boolean =>
  [...cell.querySelectorAll<HTMLElement>(':scope > p')].some((p) => p.offsetHeight > 1.6 * (parseFloat(getComputedStyle(p).lineHeight) || Infinity));

/** Lays the table out on single lines for a moment and reads what each column wants. */
function measureColumns(block: HTMLElement, table: HTMLElement, count: number): ColumnNeed[] {
  const height = block.style.height;
  // the page must not get shorter meanwhile, or its scroll position would move
  block.style.height = `${String(block.offsetHeight)}px`;
  block.classList.add('nv-measure');
  const head = [...table.querySelectorAll<HTMLElement>('tr:first-child > *')];
  const zoom = zoomOf(table);
  const widthOf = (i: number): number => Math.ceil((head[i]?.getBoundingClientRect().width ?? DRAG_MIN * zoom) / zoom) + 1; // a hair more, so rounding never wraps the last letter
  const rows = [...table.querySelectorAll('tr')].slice(1);
  const empty = (i: number): boolean => rows.every((r) => { const cell = r.children[i]; return !cell?.textContent.trim() && !cell?.querySelector('img'); });
  const needs = Array.from({ length: count }, (_, i) => {
    const th = head[i];
    const cs = th && getComputedStyle(th);
    const header = th && cs ? Math.ceil(textWidth(th) + parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight)) + 1 : DRAG_MIN;
    return { natural: Math.max(widthOf(i), empty(i) ? NEW_COLUMN : 0), header, word: 0 };
  });
  block.classList.add('nv-measure-word');
  needs.forEach((n, i) => { n.word = widthOf(i); });
  block.classList.remove('nv-measure', 'nv-measure-word');
  block.style.height = height;
  return needs;
}

/** Fonts or text size changed: size every table again. */
export function remeasureTables(): void {
  requestAnimationFrame(() => { for (const s of sizers) s.remeasure(); });
}

/** what an export needs to size a table as it is on screen */
export interface TableSizing { needs: ColumnNeed[]; hand: number[] | null }

/** Every table of an editor, in document order, for export. */
export function tableSizings(root: HTMLElement): TableSizing[] {
  for (const s of sizers) if (root.contains(s.root)) return s.sizings();
  return [];
}

/** `docId` names the document whose dragged widths are remembered. */
export function tableColumns(docId: () => string): MilkdownPlugin {
  return $prose(() => new Plugin({
    key: new PluginKey('nv-table-columns'),
    view: (view) => {
      const sizer = new TableSizer(view, docId);
      return { update: () => { sizer.sync(); }, destroy: () => { sizer.destroy(); } };
    },
  }));
}
