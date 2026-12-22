// LTR islands in the editor: English phrases, URLs and paths keep their own order inside Persian lines.
import { $prose } from '@milkdown/kit/utils';
import { Plugin, PluginKey } from '@milkdown/kit/prose/state';
import type { Transaction } from '@milkdown/kit/prose/state';
import type { Node as ProseNode } from '@milkdown/kit/prose/model';
import { Decoration, DecorationSet } from '@milkdown/kit/prose/view';
import { changedBlocks } from './changed-blocks.js';
import { isolateMark } from './ltr-isolate.js';
import { HOLE, ltrRanges } from './ltr-phrases.js';
import type { TextRange } from './ltr-phrases.js';

const cache = new WeakMap<ProseNode, TextRange[]>();

function islandsOf(block: ProseNode): TextRange[] {
  const cached = cache.get(block);
  if (cached) return cached;
  let text = '', plain = '';
  block.forEach((child) => {
    const has = (name: string): boolean => child.marks.some((m) => m.type.name === name);
    const hole = HOLE.repeat(child.nodeSize);
    const own = child.type.name === 'hardbreak' ? '\n' : child.isText && !has('inlineCode') ? child.text ?? '' : hole;
    text += own;
    plain += has('link') ? hole : own;
  });
  const found = ltrRanges(text, plain);
  cache.set(block, found);
  return found;
}

// One pair of invisible marks goes around a phrase. An inline decoration would be cut wherever the style
// changes or a search result is highlighted, and several isolates side by side shuffle the words.
// `raw`: as a non-editable element, a mark stopped the caret and Backspace at the end of the phrase.
const markAt = (pos: number, side: 'start' | 'end'): Decoration =>
  Decoration.widget(pos, () => isolateMark(side), { side: side === 'start' ? 1 : -1, key: `nv-iso-${side}`, marks: [], ignoreSelection: true, raw: true });

function islandDecos(doc: ProseNode, from = 0, to = doc.content.size): Decoration[] {
  const decos: Decoration[] = [];
  doc.nodesBetween(from, to, (node, pos) => {
    if (node.type.spec.code) return false;
    if (!node.isTextblock) return true;
    for (const [a, b] of islandsOf(node)) decos.push(markAt(pos + 1 + a, 'start'), markAt(pos + 1 + b, 'end'));
    return false;
  });
  return decos;
}

function update(tr: Transaction, old: DecorationSet): DecorationSet {
  if (!tr.docChanged) return old;
  let set = old.map(tr.mapping, tr.doc);
  // an edit only redoes the blocks it touched (big files: a full rebuild per keystroke was slow)
  for (const [from, to] of changedBlocks(tr)) {
    const stale = set.find(from, to, () => true).filter((d) => d.from >= from && d.to <= to);
    set = set.remove(stale).add(tr.doc, islandDecos(tr.doc, from, to));
  }
  return set;
}

const KEY = new PluginKey<DecorationSet>('nv-ltr-islands');
/** English phrases, URLs and paths keep their own order inside Persian lines. */
export const ltrIslands = $prose(() => new Plugin({
  key: KEY,
  state: { init: (_, s) => DecorationSet.create(s.doc, islandDecos(s.doc)), apply: update },
  props: { decorations: (s) => KEY.getState(s) },
}));
