// A little more room where a line of a table cell ends in a break, so several items in one cell read as items (#182).
// A `<br>` can't have a height, but an element around it makes its line taller. An element beside it got in the
// way of the caret: the down key skipped a line or went to the next cell.
import { $prose } from '@milkdown/kit/utils';
import { Plugin, PluginKey } from '@milkdown/kit/prose/state';
import { Decoration, DecorationSet } from '@milkdown/kit/prose/view';
import type { Node as ProseNode } from '@milkdown/kit/prose/model';
import { redoneWhereChanged } from './changed-blocks.js';

const GAP = 'nv-line-gap';

/** moved down by half of what it adds, so all of that is below the line */
export const LINE_GAP_CSS = `
.${GAP} { line-height: calc(var(--line-height) * 1em + 0.25em); vertical-align: -0.125em; }
`;

function gapsIn(doc: ProseNode, from = 0, to = doc.content.size): Decoration[] {
  const gaps: Decoration[] = [];
  doc.nodesBetween(from, to, (node, pos, parent) => {
    if (!node.isTextblock) return true;
    if (!parent || !/^table_(?:cell|header)$/.test(parent.type.name)) return false;
    node.forEach((child, offset) => {
      if (child.type.name !== 'hardbreak' || child.attrs.isInline) return;
      gaps.push(Decoration.inline(pos + 1 + offset, pos + 2 + offset, { nodeName: 'span', class: GAP }));
    });
    return false;
  });
  return gaps;
}

const KEY = new PluginKey<DecorationSet>(GAP);
export const cellLineGaps = $prose(() => new Plugin({
  key: KEY,
  state: { init: (_, state) => DecorationSet.create(state.doc, gapsIn(state.doc)), apply: (tr, old) => redoneWhereChanged(tr, old, gapsIn) },
  props: { decorations: (state) => KEY.getState(state) },
}));

/** the same room in an exported page */
export function addLineGaps(page: Document): void {
  for (const br of page.querySelectorAll('td br, th br')) {
    const gap = page.createElement('span');
    gap.className = GAP;
    br.replaceWith(gap);
    gap.append(br);
  }
}
