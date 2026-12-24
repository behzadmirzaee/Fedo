// Delete and Backspace on selected cells (#116): rows, columns or a table selected in full go away themselves.
// prosemirror-tables alone only empties the cells, so on rows that are already empty the key would do nothing.
import { Plugin, PluginKey, TextSelection } from '@milkdown/kit/prose/state';
import { CellSelection, deleteCellSelection, deleteColumn, deleteTable, selectedRect } from '@milkdown/kit/prose/tables';
import { $prose } from '@milkdown/kit/utils';
import type { Command, EditorState, Transaction } from '@milkdown/kit/prose/state';
import type { EditorView } from '@milkdown/kit/prose/view';
import { closestFrom } from './dom.js';

/** how many whole rows and columns are selected; 0 when the selection doesn't cover them from end to end */
export interface WholeCells { rows: number; cols: number }

/** The whole rows and columns in the selection. */
export function wholeCells(state: EditorState): WholeCells {
  const sel = state.selection;
  if (!(sel instanceof CellSelection)) return { rows: 0, cols: 0 };
  const rect = selectedRect(state);
  return {
    rows: sel.isRowSelection() ? rect.bottom - rect.top : 0,
    cols: sel.isColSelection() ? rect.right - rect.left : 0,
  };
}

function emptyHeader(tr: Transaction, tableStart: number): void {
  const header = tr.doc.resolve(tableStart).nodeAfter;
  if (!header) return;
  const cells: { from: number; to: number }[] = [];
  header.forEach((cell, offset) => {
    const from = tableStart + 1 + offset + 1;
    cells.push({ from, to: from + cell.content.size });
  });
  const blank = header.firstChild?.type.createAndFill()?.content;
  if (!blank) return;
  // from the last cell back, so the positions of the ones before it stay true
  for (const { from, to } of cells.reverse()) tr.replaceWith(from, to, blank);
}

/** Removes the selected rows. A Markdown table can't lose its header, so a selected header is only emptied. */
const deleteWholeRows: Command = (state, dispatch) => {
  const { table, tableStart, top, bottom } = selectedRect(state);
  const first = Math.max(top, 1);
  if (first >= bottom) return deleteCellSelection(state, dispatch);
  let from = tableStart;
  for (let i = 0; i < first; i++) from += table.child(i).nodeSize;
  let to = from;
  for (let i = first; i < bottom; i++) to += table.child(i).nodeSize;
  const tr = state.tr.delete(from, to);
  if (top === 0) emptyHeader(tr, tableStart);
  const rowsLeft = table.childCount - (bottom - first);
  let caretRow = tableStart;
  for (let i = 0; i < Math.min(top, rowsLeft - 1); i++) caretRow += tr.doc.resolve(caretRow).nodeAfter?.nodeSize ?? 0;
  tr.setSelection(TextSelection.near(tr.doc.resolve(caretRow + 2)));
  dispatch?.(tr.scrollIntoView());
  return true;
};

/** Delete on selected cells: what is selected in full is removed, loose cells are emptied. False without selected cells. */
export const deleteSelectedCells: Command = (state, dispatch) => {
  const { rows, cols } = wholeCells(state);
  if (rows && cols) return deleteTable(state, dispatch);
  if (rows) return deleteWholeRows(state, dispatch);
  if (cols) return deleteColumn(state, dispatch);
  return deleteCellSelection(state, dispatch);
};

const isDeleteKey = (e: KeyboardEvent): boolean =>
  (e.key === 'Delete' || e.key === 'Backspace') && !e.shiftKey && !e.altKey && !e.isComposing;

// A listener of its own: the table block keeps mouse events inside it away from ProseMirror's handlers.
function keepOnRightClick(view: EditorView, e: MouseEvent): void {
  if (e.button !== 2 || !(view.state.selection instanceof CellSelection)) return;
  if (closestFrom(e.target, '.selectedCell')) e.preventDefault();
}

/** Milkdown plugin: the Delete keys above, and a right-click on selected cells keeps them selected for the menu. */
export const tableDelete = $prose(() => new Plugin({
  key: new PluginKey('nv-table-delete-keys'),
  view: (view) => {
    const keep = (e: MouseEvent): void => { keepOnRightClick(view, e); };
    view.dom.addEventListener('mousedown', keep, true);
    return { destroy: () => { view.dom.removeEventListener('mousedown', keep, true); } };
  },
  props: {
    // DOM events come before every plugin's handleKeyDown, so this runs ahead of prosemirror-tables
    handleDOMEvents: {
      keydown: (view, e) => {
        if (!view.editable || !isDeleteKey(e) || !deleteSelectedCells(view.state, view.dispatch)) return false;
        e.preventDefault();
        return true;
      },
    },
  },
}));
