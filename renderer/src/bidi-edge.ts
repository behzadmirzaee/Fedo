// The edge of an English phrase or a number in a Persian line (or of Persian in an English one) means two places at once:
// the start of the phrase, and the end of it where the line goes on. The browser answers with the far one.
import type { EditorView } from '@milkdown/kit/prose/view';

export interface Point { left: number; top: number }

export interface BidiEdge {
  /** the place beside the letter under the pointer */
  inner: number;
  /** the place the browser gives, at the other end of the phrase */
  outer: number;
}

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

function textsUnder(root: Element, point: Point): Text[] {
  const texts: Text[] = [];
  const walker = textWalker(root);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (!(node instanceof Text) || node.parentElement?.closest('[contenteditable="false"]')) continue;
    range.selectNodeContents(node);
    if (Array.from(range.getClientRects()).some((rect) => covers(rect, point, SLACK))) texts.push(node);
  }
  return texts;
}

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

/** the place beside the letter at `point` when that letter is not next to `pos` in the text, only on the screen */
function farPlace(view: EditorView, pos: number, point: Point): number | null {
  const { doc } = view.state;
  const $pos = doc.resolve(pos);
  const block = view.nodeDOM($pos.before());
  const letter = block instanceof Element ? letterUnder(block, point) : null;
  if (!letter) return null;
  const [start, end] = sidesOf(letter).map((at) => view.posAtDOM(letter.node, at));
  if (start === undefined || end === undefined || start < $pos.start() || end > $pos.end()) return null;
  const between = pos >= end ? doc.textBetween(end, pos) : doc.textBetween(pos, start);
  if (!LETTER_BETWEEN.test(between)) return null;
  return pos >= end ? start : end;
}

/** the point just past the nearer side of a letter */
const pastSide = (rect: DOMRect, { left, top }: Point): Point =>
  ({ left: left < (rect.left + rect.right) / 2 ? rect.left - STEP : rect.right + STEP, top });

/** Both meanings of a point on the edge of a phrase, on either side of it; null anywhere else. `pos` is what the browser made of the point. */
export function bidiEdgeAt(view: EditorView, pos: number, point: Point): BidiEdge | null {
  const { parent } = view.state.doc.resolve(pos);
  if (!parent.isTextblock || parent.type.spec.code) return null;
  const beside = rectBeside(view, pos, point);
  const across = beside ? pastSide(beside, point) : point;
  if (beside && rectBeside(view, pos, across)) return null;
  const inner = farPlace(view, pos, across);
  return inner === null ? null : { inner, outer: pos };
}
