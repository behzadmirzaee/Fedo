// Ctrl+A inside a table goes step by step: the cell, then the table, then (the caller's part) the whole document.
import { NodeSelection, Plugin, PluginKey, TextSelection } from '@milkdown/kit/prose/state';
import { CellSelection, TableMap } from '@milkdown/kit/prose/tables';
import { Decoration, DecorationSet } from '@milkdown/kit/prose/view';
import { $prose } from '@milkdown/kit/utils';
import type { Node, ResolvedPos } from '@milkdown/kit/prose/model';
import type { EditorState } from '@milkdown/kit/prose/state';
import type { EditorView } from '@milkdown/kit/prose/view';
import { closestFrom } from './dom.js';

interface CellSpot { cell: Node; cellPos: number; table: Node; tablePos: number }

function cellAround($pos: ResolvedPos): CellSpot | null {
  for (let d = $pos.depth; d > 1; d--) {
    if ($pos.node(d - 2).type.name === 'table') return { cell: $pos.node(d), cellPos: $pos.before(d), table: $pos.node(d - 2), tablePos: $pos.before(d - 2) };
  }
  return null;
}

/** the selection is all of the cell's text (an empty cell has none, so it never is) */
function isWholeCell(state: EditorState, spot: CellSpot): boolean {
  const { from, to, empty } = state.selection;
  if (empty || !(state.selection instanceof TextSelection)) return false;
  const first = TextSelection.atStart(spot.cell).from, last = TextSelection.atEnd(spot.cell).to;
  return from <= spot.cellPos + 1 + first && to >= spot.cellPos + 1 + last;
}

function selectTable(view: EditorView, spot: CellSpot): void {
  const map = TableMap.get(spot.table).map;
  const first = map[0], last = map[map.length - 1];
  if (first === undefined || last === undefined) return;
  view.dispatch(view.state.tr.setSelection(CellSelection.create(view.state.doc, spot.tablePos + 1 + first, spot.tablePos + 1 + last)));
}

function selectCell(view: EditorView, spot: CellSpot): void {
  const { doc, tr } = view.state;
  const start = spot.cellPos + 1;
  // an empty cell has no text to select: the cell itself is
  const selection = spot.cell.textContent
    ? TextSelection.create(doc, start + TextSelection.atStart(spot.cell).from, start + TextSelection.atEnd(spot.cell).to)
    : CellSelection.create(doc, spot.cellPos);
  view.dispatch(tr.setSelection(selection));
}

/** One step wider than the current selection. False when there is no table, or all of it is selected already. */
export function selectAllInTable(view: EditorView): boolean {
  const { state } = view;
  const sel = state.selection;
  if (sel instanceof CellSelection) {
    if (sel.isRowSelection() && sel.isColSelection()) return false;
    const spot = cellAround(state.doc.resolve(sel.$anchorCell.pos + 1));
    if (!spot) return false;
    selectTable(view, spot);
    view.focus();
    return true;
  }
  const spot = cellAround(sel instanceof NodeSelection ? state.doc.resolve(sel.from) : sel.$from);
  if (!spot || sel.to > spot.cellPos + spot.cell.nodeSize) return false;
  if (isWholeCell(state, spot)) selectTable(view, spot);
  else selectCell(view, spot);
  view.focus();
  return true;
}

/** The same steps in a read-only document, where only the browser's own selection exists. */
export function selectAllInReadOnlyTable(root: HTMLElement): boolean {
  const sel = getSelection();
  const cell = closestFrom(sel?.anchorNode instanceof Element ? sel.anchorNode : sel?.anchorNode?.parentElement ?? null, 'td, th');
  const table = cell && closestFrom(cell, 'table');
  if (!sel || !cell || !table || !root.contains(table)) return false;
  const bare = (text: string): string => text.replace(/\s+/g, '');
  const has = (el: HTMLElement): boolean => bare(sel.toString()) === bare(el.innerText);
  if (has(table)) return false;
  sel.selectAllChildren(!sel.isCollapsed && has(cell) ? table : cell);
  return true;
}

/** A cell whose whole text is selected is tinted like a selected cell, so the first step can be seen; Escape steps back out. */
export const tableSelection = $prose(() => new Plugin({
  key: new PluginKey('nv-whole-cell'),
  props: {
    // Escape leaves selected cells (and closes their toolbar): the caret goes into the last one
    handleKeyDown: (view, e) => {
      const { state } = view;
      if (e.key !== 'Escape' || !(state.selection instanceof CellSelection)) return false;
      view.dispatch(state.tr.setSelection(TextSelection.near(state.doc.resolve(state.selection.$headCell.pos + 1))));
      return true;
    },
    decorations: (state) => {
      const spot = state.selection instanceof TextSelection && !state.selection.empty ? cellAround(state.selection.$from) : null;
      if (!spot || !isWholeCell(state, spot) || state.selection.to > spot.cellPos + spot.cell.nodeSize) return DecorationSet.empty;
      return DecorationSet.create(state.doc, [Decoration.node(spot.cellPos, spot.cellPos + spot.cell.nodeSize, { class: 'nv-cell-all' })]);
    },
  },
}));
