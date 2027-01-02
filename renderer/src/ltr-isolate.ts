// Keeps Persian and English in order in ordinary DOM: exports, the outline, answers, the translator and version history.
import { persianInCode } from './code-text.js';
import { phoneNumbersIn } from './long-numbers.js';
import { HOLE, ltrRanges, ltrRangesInSource } from './ltr-phrases.js';
import type { TextRange } from './ltr-phrases.js';
import { LRI, PDI, START } from './marked-text.js';
import { dirOfCode, dirOfText } from './text-direction.js';
import type { TextDir } from './text-direction.js';

/** Invisible direction marks. Drawn by CSS, so copied text and saved files never hold them. */
export const ISOLATE_CSS = `
.nv-iso-a::before { content: '\\2066'; }
.nv-iso-z::before { content: '\\2069'; }
`;
/** a key of a shortcut in the app itself; `<kbd>` of a document is text like the rest of its line */
const NOT_TEXT = 'code, pre, svg, kbd:not([data-nv-tag]), .katex, [data-type]';
const TEXT_BLOCKS = 'p, h1, h2, h3, h4, h5, h6, li, td, th, figcaption';

type MarkSide = 'start' | 'end';

/** An empty element that opens or closes a left-to-right run at its place. */
export function isolateMark(side: MarkSide, doc: Document = document): HTMLElement {
  const mark = doc.createElement('span');
  mark.className = side === 'start' ? 'nv-iso-a' : 'nv-iso-z';
  mark.setAttribute('aria-hidden', 'true');
  return mark;
}

/** a text, or an element that counts as one character (HOLE) */
interface Piece { node: Text | Element; from: number }

function readBlock(block: Element): { text: string; links: TextRange[]; pieces: Piece[] } {
  const pieces: Piece[] = [];
  const links: TextRange[] = [];
  let text = '';
  const walk = (parent: Node): void => {
    for (const child of parent.childNodes) {
      if (child.nodeType === Node.TEXT_NODE) {
        const value = child.nodeValue ?? '';
        pieces.push({ node: child as Text, from: text.length });
        text += value;
      } else if (child.nodeName === 'BR') {
        text += '\n';
      } else if (child.nodeType === Node.ELEMENT_NODE) {
        const from = text.length;
        if ((child as Element).matches(NOT_TEXT)) {
          pieces.push({ node: child as Element, from });
          text += HOLE;
        } else walk(child);
        if (child.nodeName === 'A') links.push([from, text.length]);
      }
    }
  };
  walk(block);
  return { text, links, pieces };
}

/** a phrase starts in the piece that holds its first letter and ends in the one that holds its last */
const pieceAt = (pieces: readonly Piece[], at: number, side: MarkSide): Piece | undefined =>
  pieces.findLast((p) => p.from <= (side === 'start' ? at : at - 1));

function insertMark(pieces: Piece[], at: number, side: MarkSide): void {
  const piece = pieceAt(pieces, at, side);
  if (!piece) return;
  const { node, from } = piece;
  const mark = isolateMark(side, node.ownerDocument);
  // phrase borders come right to left, so cutting a node never moves the borders still to come
  const length = node instanceof Text ? node.length : 1;
  const offset = Math.min(at - from, length);
  if (offset === 0) node.before(mark);
  else if (offset === length) node.after(mark);
  else if (node instanceof Text) node.splitText(offset).before(mark);
}

/** Marks the English phrases of one line or block of text. */
export function isolatePhrases(block: Element, { raw = false, inRtl = false } = {}): void {
  const { text, links, pieces } = readBlock(block);
  const ranges = raw ? ltrRangesInSource(text) : ltrRanges(text, { links, inRtl });
  for (const [from, to] of ranges.toReversed()) {
    insertMark(pieces, to, 'end');
    insertMark(pieces, from, 'start');
  }
}

/** Gives plain text outside the editor the side and the order the same text has in a document. */
export function orderText<T extends HTMLElement>(node: T, whenNoLetters: TextDir | 'auto' = 'auto'): T {
  node.dir = dirOfText(node.textContent) ?? whenNoLetters;
  isolatePhrases(node);
  return node;
}

/** puts each range of the line's text in a span of its own */
function wrapRanges(line: Element, ranges: readonly TextRange[], finish: (piece: HTMLElement) => void): void {
  if (!ranges.length) return;
  const text = line.textContent;
  const parts: (string | Node)[] = [];
  let at = 0;
  for (const [from, to] of ranges) {
    const piece = line.ownerDocument.createElement('span');
    piece.textContent = text.slice(from, to);
    finish(piece);
    parts.push(text.slice(at, from), piece);
    at = to;
  }
  line.replaceChildren(...parts, text.slice(at));
}

/** A line of code: every Persian string, comment and value in it reads right to left in its own place. */
export function orderCodeLine(line: Element): void {
  wrapRanges(line, persianInCode(line.textContent), (words) => { orderText(words); });
}

/** One line of SVG text, which has no direction of its own: the marks are characters inside it. */
export function orderDrawnLine(line: Element): void {
  const { text, pieces } = readBlock(line);
  if (dirOfText(text) !== 'rtl') return;
  // in the same text node as the letters: next to a node of its own, the first letter was drawn apart from its word
  const insert = (at: number, side: MarkSide, mark: string): void => {
    const piece = pieceAt(pieces, at, side);
    if (piece?.node instanceof Text) piece.node.insertData(at - piece.from, mark);
  };
  insert(text.length, 'end', PDI);
  for (const [from, to] of ltrRanges(text).toReversed()) {
    insert(to, 'end', PDI);
    insert(from, 'start', LRI);
  }
  insert(0, 'start', START.rtl);
}

/** Persian words inside drawn formulas (\text{…}). */
export function orderFormulas(root: ParentNode): void {
  for (const words of root.querySelectorAll<HTMLElement>('.katex-html .text')) {
    if (dirOfText(words.textContent) === 'rtl') orderText(words);
  }
}

/** Inline code takes its side from its own text. */
export function orderCode(root: ParentNode): void {
  for (const code of root.querySelectorAll<HTMLElement>('code')) {
    if (code.closest('pre')) continue;
    code.dir = dirOfCode(code.textContent);
    if (code.dir === 'ltr') orderCodeLine(code);
    else wrapRanges(code, phoneNumbersIn(code.textContent), (number) => { number.dir = 'ltr'; });
  }
}

/** Marks the English phrases in every paragraph, heading, list item and cell under `root`. */
export function isolateAll(root: ParentNode): void {
  orderCode(root);
  for (const block of root.querySelectorAll(TEXT_BLOCKS)) {
    if (!block.querySelector(`${TEXT_BLOCKS}, ul, ol, pre`)) isolatePhrases(block);
  }
}
