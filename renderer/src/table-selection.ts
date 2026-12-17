// After a selected row or column is deleted, prosemirror-tables leaves the neighbour selected,
// so one more Delete would remove it too. Put a plain caret in that neighbour instead.
import { Plugin, PluginKey, TextSelection } from '@milkdown/kit/prose/state';
import type { Selection } from '@milkdown/kit/prose/state';
import { CellSelection, TableMap } from '@milkdown/kit/prose/tables';
import { $prose } from '@milkdown/kit/utils';

interface TableShape { width: number; height: number }

function shapeOf(sel: CellSelection): TableShape {
  const map = TableMap.get(sel.$anchorCell.node(-1));
  return { width: map.width, height: map.height };
}

/** position of the first cell (top row, first column) of a cell selection */
function firstCellPos(sel: CellSelection): number {
  const start = sel.$anchorCell.start(-1);
  const map = TableMap.get(sel.$anchorCell.node(-1));
  const rect = map.rectBetween(sel.$anchorCell.pos - start, sel.$headCell.pos - start);
  return start + (map.map[rect.top * map.width + rect.left] ?? 0);
}

/** true when `after` is a cell selection left behind by removing rows or columns from `before`'s table */
export function selectionOutlivedDelete(before: Selection, after: Selection): after is CellSelection {
  if (!(before instanceof CellSelection) || !(after instanceof CellSelection)) return false;
  const was = shapeOf(before);
  const now = shapeOf(after);
  return now.width < was.width || now.height < was.height;
}

/** Milkdown plugin: no cell selection survives deleting a row or column */
export const caretAfterTableDelete = $prose(() => new Plugin({
  key: new PluginKey('nv-table-delete'),
  appendTransaction(trs, oldState, newState) {
    if (!trs.some((tr) => tr.docChanged)) return null;
    const after = newState.selection;
    if (!selectionOutlivedDelete(oldState.selection, after)) return null;
    return newState.tr.setSelection(TextSelection.near(newState.doc.resolve(firstCellPos(after)), 1));
  },
}));
