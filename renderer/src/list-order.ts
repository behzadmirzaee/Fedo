// Milkdown renumbers ordered lists only after plain edits; a cut, paste or drop carries a
// "uiEvent" tag, so it left the numbers as they were (1, 3, 4…). This renumbers after those too.
import { Plugin, PluginKey } from '@milkdown/kit/prose/state';
import type { EditorState, Transaction } from '@milkdown/kit/prose/state';
import { $prose } from '@milkdown/kit/utils';

/** a transaction that gives every item of every ordered list its running number, or null when all are right */
export function relabelOrderedLists(state: EditorState): Transaction | null {
  const orderedList = state.schema.nodes['ordered_list'];
  const listItem = state.schema.nodes['list_item'];
  if (!orderedList || !listItem) return null;
  const tr = state.tr;
  state.doc.descendants((node, pos) => {
    if (node.type !== orderedList) return true;
    const first = Number(node.attrs['order'] ?? 1) || 1;
    node.forEach((item, offset, index) => {
      if (item.type !== listItem) return;
      const label = `${first + index}.`;
      if (item.attrs['label'] !== label) tr.setNodeMarkup(pos + 1 + offset, undefined, { ...item.attrs, label });
    });
    return true;
  });
  return tr.docChanged ? tr.setMeta('addToHistory', false) : null;
}

/** Milkdown plugin: ordered lists keep running numbers after a cut, paste or drop */
export const listOrderAfterUiEvents = $prose(() => new Plugin({
  key: new PluginKey('nv-list-order'),
  appendTransaction(trs, _oldState, newState) {
    if (!trs.some((tr) => tr.docChanged && tr.getMeta('uiEvent') !== undefined)) return null;
    return relabelOrderedLists(newState);
  },
}));
