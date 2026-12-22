// Keeps English phrases of Persian text in order in ordinary DOM: exports, the outline, answers and version history.
import { HOLE, ltrRanges, ltrRangesInSource } from './ltr-phrases.js';
import type { TextRange } from './ltr-phrases.js';

/** Invisible direction marks. Drawn by CSS, so copied text and saved files never hold them. */
export const ISOLATE_CSS = `
.nv-iso-a::before { content: '\\2066'; }
.nv-iso-z::before { content: '\\2069'; }
`;
const NOT_TEXT = 'code, pre, svg, kbd, .katex, [data-type]';
const TEXT_BLOCKS = 'p, h1, h2, h3, h4, h5, h6, li, td, th, figcaption';

/** An empty element that opens or closes a left-to-right run at its place. */
export function isolateMark(side: 'start' | 'end', doc: Document = document): HTMLElement {
  const mark = doc.createElement('span');
  mark.className = side === 'start' ? 'nv-iso-a' : 'nv-iso-z';
  mark.setAttribute('aria-hidden', 'true');
  return mark;
}

interface Piece { node: Text; from: number }

function readBlock(block: Element): { text: string; plain: string; pieces: Piece[] } {
  const pieces: Piece[] = [];
  let text = '', plain = '';
  const walk = (parent: Node, inLink: boolean): void => {
    for (const child of parent.childNodes) {
      if (child.nodeType === Node.TEXT_NODE) {
        const value = child.nodeValue ?? '';
        pieces.push({ node: child as Text, from: text.length });
        text += value;
        plain += inLink ? HOLE.repeat(value.length) : value;
      } else if (child.nodeName === 'BR') {
        text += '\n';
        plain += '\n';
      } else if (child.nodeType === Node.ELEMENT_NODE) {
        if ((child as Element).matches(NOT_TEXT)) { text += HOLE; plain += HOLE; } else walk(child, inLink || child.nodeName === 'A');
      }
    }
  };
  walk(block, false);
  return { text, plain, pieces };
}

function insertMark(pieces: Piece[], at: number, side: 'start' | 'end'): void {
  // a phrase starts in the piece that holds its first letter and ends in the one that holds its last
  const inside = side === 'start' ? at : at - 1;
  const piece = pieces.findLast((p) => p.from <= inside);
  if (!piece) return;
  const { node, from } = piece;
  const mark = isolateMark(side, node.ownerDocument);
  // phrase borders come right to left, so cutting a node never moves the borders still to come
  const offset = Math.min(at - from, node.length);
  if (offset === 0) node.before(mark);
  else if (offset === node.length) node.after(mark);
  else node.splitText(offset).before(mark);
}

function markRanges(pieces: Piece[], ranges: TextRange[]): void {
  for (const [from, to] of ranges.toReversed()) {
    insertMark(pieces, to, 'end');
    insertMark(pieces, from, 'start');
  }
}

/** Marks the English phrases of one line or block of text. */
export function isolatePhrases(block: Element, raw = false): void {
  const { text, plain, pieces } = readBlock(block);
  markRanges(pieces, raw ? ltrRangesInSource(text) : ltrRanges(text, plain));
}

/** Marks the English phrases in every paragraph, heading, list item and cell under `root`. */
export function isolateAll(root: ParentNode): void {
  for (const block of root.querySelectorAll(TEXT_BLOCKS)) {
    if (!block.querySelector(`${TEXT_BLOCKS}, ul, ol, pre`)) isolatePhrases(block);
  }
}
