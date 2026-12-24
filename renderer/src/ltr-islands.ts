// Order inside a line of the editor: English phrases, URLs and paths in Persian lines, and Persian inline code.
import { $prose } from '@milkdown/kit/utils';
import { Plugin, PluginKey } from '@milkdown/kit/prose/state';
import type { Transaction } from '@milkdown/kit/prose/state';
import type { Node as ProseNode } from '@milkdown/kit/prose/model';
import { Decoration, DecorationSet } from '@milkdown/kit/prose/view';
import type { Isolate } from './bidi-phrases.js';
import { changedBlocks } from './changed-blocks.js';
import { persianInCode } from './code-text.js';
import { isolateMark } from './ltr-isolate.js';
import { HOLE, ltrRanges } from './ltr-phrases.js';
import type { TextRange } from './ltr-phrases.js';
import { dirOfCode } from './text-direction.js';
import type { TextDir } from './text-direction.js';

interface Islands { ltr: TextRange[]; persianCode: TextRange[]; code: TextRange[]; persianInCode: TextRange[]; plain: string }

const cache = new WeakMap<ProseNode, Islands>();

/** joins the pieces a link or a code was cut into (part of it bold) */
function extend(ranges: TextRange[], from: number, to: number, sameAsLast: boolean): void {
  const last = ranges.at(-1);
  if (sameAsLast && last?.[1] === from) last[1] = to;
  else ranges.push([from, to]);
}

function islandsOf(block: ProseNode): Islands {
  const cached = cache.get(block);
  if (cached) return cached;
  let text = '', plain = '', linkedTo: unknown = null;
  const links: TextRange[] = [], codes: TextRange[] = [];
  block.forEach((child) => {
    const markOf = (name: string) => child.marks.find((m) => m.type.name === name);
    const from = text.length;
    const own = child.type.name === 'hardbreak' ? '\n' : child.isText ? child.text ?? '' : HOLE.repeat(child.nodeSize);
    const isCode = !!markOf('inlineCode');
    text += isCode ? HOLE.repeat(child.nodeSize) : own;
    plain += own;
    if (isCode) extend(codes, from, text.length, true);
    const link = markOf('link')?.attrs.href as unknown;
    if (link !== undefined) extend(links, from, text.length, link === linkedTo);
    linkedTo = link;
  });
  const isPersian = ([from, to]: TextRange): boolean => dirOfCode(plain.slice(from, to)) === 'rtl';
  const found = {
    ltr: ltrRanges(text, { links }),
    plain,
    persianCode: codes.filter(isPersian),
    code: codes.filter((code) => !isPersian(code)),
    persianInCode: codes.filter((code) => !isPersian(code))
      .flatMap(([from, to]) => persianInCode(plain.slice(from, to)).map(([a, b]): TextRange => [from + a, from + b])),
  };
  cache.set(block, found);
  return found;
}

/** The text of a block, and the pieces of it that keep a direction of their own. */
export function isolatesOf(block: ProseNode): { text: string; isolates: Isolate[] } {
  const { plain, ltr, code, persianCode, persianInCode: words } = islandsOf(block);
  const as = (dir: TextDir) => (range: TextRange): Isolate => ({ range, dir });
  return { text: plain, isolates: [...[...ltr, ...code].map(as('ltr')), ...[...persianCode, ...words].map(as('rtl'))] };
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
    const { ltr, persianCode, persianInCode: words } = islandsOf(node);
    for (const [a, b] of ltr) decos.push(markAt(pos + 1 + a, 'start'), markAt(pos + 1 + b, 'end'));
    // the class sits inside <code>; style.css turns the whole <code> around with :has()
    for (const [a, b] of persianCode) decos.push(Decoration.inline(pos + 1 + a, pos + 1 + b, { class: 'nv-fa-code' }));
    for (const [a, b] of words) decos.push(Decoration.inline(pos + 1 + a, pos + 1 + b, { class: 'nv-cm-rtl' }));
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
/** English phrases, URLs and paths keep their own order inside Persian lines, and Persian inline code reads right to left. */
export const ltrIslands = $prose(() => new Plugin({
  key: KEY,
  state: { init: (_, s) => DecorationSet.create(s.doc, islandDecos(s.doc)), apply: update },
  props: { decorations: (s) => KEY.getState(s) },
}));
