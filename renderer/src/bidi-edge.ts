// Finds the edges of phrases under the mouse, from where the letters are on the screen (see phrase-press.ts).
import type { EditorView } from '@milkdown/kit/prose/view';
import type { ResolvedPos } from '@milkdown/kit/prose/model';
import { bidiLine, phrasesBeside } from './bidi-phrases.js';
import type { BidiLine } from './bidi-phrases.js';
import { isolatesOf } from './ltr-islands.js';
import type { BidiEdge } from './phrase-press.js';

export interface Point { left: number; top: number }

interface Letter { node: Text; at: number }

/** inline code has a little padding: a press there still means its first or last letter */
const SLACK = 3;
/** how far to look past a letter for the next one */
const STEP = 1.5;
/** the second half of an emoji, vowel marks and joiners: no caret place before them */
const PART_OF_LETTER = /\p{M}|[\u200c-\u200f]|[\udc00-\udfff]/u;
const LETTER_BETWEEN = /[^\p{M}\p{Cf}]/u;

const range = document.createRange();

const covers = (rect: DOMRect, { left, top }: Point, slack = 0): boolean =>
  rect.width > 0 && left >= rect.left - slack && left <= rect.right + slack && top >= rect.top && top <= rect.bottom;

function rectUnder({ node, at }: Letter, point: Point, slack = 0): DOMRect | null {
  if (at < 0 || at >= node.data.length) return null;
  range.setStart(node, at);
  range.setEnd(node, at + 1);
  return Array.from(range.getClientRects()).find((rect) => covers(rect, point, slack)) ?? null;
}

const textWalker = (root: Node): TreeWalker => document.createTreeWalker(root, NodeFilter.SHOW_TEXT);

/** the letters right before and right after a place in the text, past the invisible marks around a phrase */
function lettersBeside(view: EditorView, pos: number, side: -1 | 1): Letter[] {
  const { node, offset } = view.domAtPos(pos, side);
  if (node instanceof Text) return [{ node, at: offset - 1 }, { node, at: offset }];
  const before = textWalker(node), after = textWalker(node);
  after.currentNode = node.childNodes[offset] ?? node;
  before.currentNode = after.currentNode;
  const last = node.childNodes[offset] ? before.previousNode() : before.lastChild();
  const next = after.currentNode instanceof Text ? after.currentNode : node.childNodes[offset] ? after.nextNode() : null;
  return [
    ...(last instanceof Text ? [{ node: last, at: last.data.length - 1 }] : []),
    ...(next instanceof Text ? [{ node: next, at: 0 }] : []),
  ];
}

/** the box of the letter under the pointer when that letter is right beside `pos` */
function rectBeside(view: EditorView, pos: number, point: Point): DOMRect | null {
  for (const letter of ([-1, 1] as const).flatMap((side) => lettersBeside(view, pos, side))) {
    const rect = rectUnder(letter, point);
    if (rect) return rect;
  }
  return null;
}

/** the editable text of a block; in a locked document everything is uneditable, so only what is inside the block counts */
function textNodes(root: Element): Text[] {
  const texts: Text[] = [];
  const walker = textWalker(root);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const fixed = node.parentElement?.closest('[contenteditable="false"]');
    if (node instanceof Text && !(fixed && fixed !== root && root.contains(fixed))) texts.push(node);
  }
  return texts;
}

const textsUnder = (root: Element, point: Point): Text[] => textNodes(root).filter((node) => {
  range.selectNodeContents(node);
  return Array.from(range.getClientRects()).some((rect) => covers(rect, point, SLACK));
});

function letterUnder(block: Element, point: Point): Letter | null {
  const code = document.elementFromPoint(point.left, point.top)?.closest('code');
  const texts = textsUnder(code && block.contains(code) ? code : block, point);
  for (const slack of code ? [0, SLACK] : [0]) {
    for (const node of texts) {
      for (let at = 0; at < node.data.length; at++) if (rectUnder({ node, at }, point, slack)) return { node, at };
    }
  }
  return null;
}

/** the two sides of a letter, never inside an emoji or between a letter and its marks */
function sidesOf({ node, at }: Letter): [start: number, end: number] {
  let start = at, end = at + 1;
  while (start > 0 && PART_OF_LETTER.test(node.data.charAt(start))) start--;
  while (end < node.data.length && PART_OF_LETTER.test(node.data.charAt(end))) end++;
  return [start, end];
}

/** the directions of a block of text, as the browser draws it */
export function lineOf(view: EditorView, $pos: ResolvedPos): BidiLine {
  const { text, isolates } = isolatesOf($pos.parent);
  const block = view.nodeDOM($pos.before());
  return bidiLine(text, isolates, block instanceof Element && getComputedStyle(block).direction === 'rtl' ? 'rtl' : 'ltr');
}

/** the edge between `pos` and the letter at `point`, when the two are neighbours only on the screen and not in the text */
function edgeBetween(view: EditorView, $pos: ResolvedPos, block: Element, point: Point): BidiEdge | null {
  const { doc } = view.state;
  const { pos } = $pos;
  const letter = letterUnder(block, point);
  if (!letter) return null;
  const [start, end] = sidesOf(letter).map((at) => view.posAtDOM(letter.node, at));
  if (start === undefined || end === undefined || start < $pos.start() || end > $pos.end()) return null;
  const [near, far] = pos >= end ? [end, start] : [start, end];
  if (!LETTER_BETWEEN.test(doc.textBetween(Math.min(pos, near), Math.max(pos, near)))) return null;
  // the browser may also answer with the place inside the phrase while the pointer is on the letter outside it
  const isOutside = phrasesBeside(lineOf(view, $pos), $pos.parentOffset)
    .some((ends) => ends.includes(near - $pos.start()));
  return isOutside ? { inner: pos, outer: near } : { inner: far, outer: pos };
}

/** the point just past the nearer side of a letter */
const pastSide = (rect: DOMRect, { left, top }: Point): Point =>
  ({ left: left < (rect.left + rect.right) / 2 ? rect.left - STEP : rect.right + STEP, top });

/** The point moved onto the text of its line: beside the line the mouse still means its first or last letter. */
function onLine(block: Element, point: Point): Point | null {
  const box = block.getBoundingClientRect();
  if (point.top < box.top || point.top > box.bottom) return null;
  const over = document.elementFromPoint(point.left, point.top);
  const fixed = over?.closest('[contenteditable="false"]');
  if (fixed && fixed !== block && block.contains(fixed)) return null;
  const rects = textNodes(block).flatMap((node) => {
    range.selectNodeContents(node);
    return Array.from(range.getClientRects());
  }).filter((rect) => rect.width > 0);
  const away = (rect: DOMRect): number => Math.max(rect.top - point.top, point.top - rect.bottom, 0);
  const nearest = rects.reduce<DOMRect | null>((best, rect) => (!best || away(rect) < away(best) ? rect : best), null);
  if (!nearest) return null;
  const top = (nearest.top + nearest.bottom) / 2;
  const line = rects.filter((rect) => rect.top < top && rect.bottom > top);
  const left = Math.min(...line.map((rect) => rect.left)), right = Math.max(...line.map((rect) => rect.right));
  return { top, left: Math.min(Math.max(point.left, left + 1), right - 1) };
}

/** Both meanings of a point on the edge of a phrase, on either side of it; null anywhere else. `pos` is what the browser made of the point. */
export function bidiEdgeAt(view: EditorView, pos: number, pointer: Point): BidiEdge | null {
  const $pos = view.state.doc.resolve(pos);
  if (!$pos.parent.isTextblock || $pos.parent.type.spec.code) return null;
  const block = view.nodeDOM($pos.before());
  const point = block instanceof Element ? onLine(block, pointer) : null;
  if (!(block instanceof Element) || !point) return null;
  const beside = rectBeside(view, pos, point);
  const across = beside ? pastSide(beside, point) : point;
  if (beside && rectBeside(view, pos, across)) return null;
  return edgeBetween(view, $pos, block, across);
}
