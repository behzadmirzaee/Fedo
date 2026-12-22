// While the caret is in a table, its empty header cells show «ستون ۱», «ستون ۲»… as a hint (never saved).
import { Plugin, PluginKey } from '@milkdown/kit/prose/state';
import { Decoration, DecorationSet } from '@milkdown/kit/prose/view';
import { $prose } from '@milkdown/kit/utils';
import type { EditorState } from '@milkdown/kit/prose/state';
import { t as tr } from './i18n.js';
import { fa } from './ui.js';

function hints(state: EditorState): DecorationSet {
  const { $from } = state.selection;
  for (let d = $from.depth; d > 0; d--) {
    if ($from.node(d).type.name !== 'table') continue;
    const decos: Decoration[] = [];
    const header = $from.node(d).firstChild;
    header?.forEach((cell, offset, i) => {
      if (cell.textContent || cell.childCount > 1 || cell.firstChild?.childCount) return;
      const pos = $from.start(d) + 1 + offset;
      decos.push(Decoration.node(pos, pos + cell.nodeSize, { class: 'nv-th-hint', 'data-hint': tr('editor.table.column', { n: fa(i + 1) }) }));
    });
    return DecorationSet.create(state.doc, decos);
  }
  return DecorationSet.empty;
}

export const tableHeaderHint = $prose(() => new Plugin({ key: new PluginKey('nv-table-header-hint'), props: { decorations: hints } }));
