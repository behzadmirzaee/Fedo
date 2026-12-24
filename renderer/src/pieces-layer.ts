// A CSS highlight is only as tall as its letters, while the browser's own selection fills the whole row.
// These strips fill the rest of the row above and below the pieces of a selection (pieces-selection.ts).
import { zoomOf } from './zoom.js';

interface Strip { left: number; width: number; top: number; bottom: number; hasTails?: boolean }

/** a row can hold smaller letters (code) and still belongs to the same grid of rows */
const EVEN_ROWS = 0.05;

/** how far the tails of letters reach below their own box, in font sizes */
const TAILS = 0.2;

/** whole pixels of the screen, as the browser paints a selection (at 125% these are not whole CSS pixels) */
const snap = (at: number): number => Math.round(at * devicePixelRatio) / devicePixelRatio;

const blockOf = (node: Node): Element | null => (node instanceof Element ? node : node.parentElement)?.closest('p, h1, h2, h3, h4, h5, h6') ?? null;

/** The top of the row that holds `middle`, and its height. */
function rowAt(block: Element, middle: number): { top: number; height: number } | null {
  const style = getComputedStyle(block);
  const zoom = zoomOf(block);
  const height = parseFloat(style.lineHeight) * zoom;
  if (!height) return null;
  const box = block.getBoundingClientRect();
  const first = box.top + (parseFloat(style.paddingTop) + parseFloat(style.borderTopWidth)) * zoom;
  const last = box.bottom - (parseFloat(style.paddingBottom) + parseFloat(style.borderBottomWidth)) * zoom;
  const rows = (last - first) / height;
  if (Math.abs(rows - Math.round(rows)) > EVEN_ROWS) return { top: middle - height / 2, height };
  return { top: first + Math.floor((middle - first) / height) * height, height };
}

function textRects(range: Range): { rect: DOMRect; node: Text }[] {
  const root = range.commonAncestorContainer;
  if (root instanceof Text) return Array.from(range.getClientRects(), (rect) => ({ rect, node: root }));
  const found: { rect: DOMRect; node: Text }[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (!(node instanceof Text) || !range.intersectsNode(node)) continue;
    const part = document.createRange();
    part.setStart(node, node === range.startContainer ? range.startOffset : 0);
    part.setEnd(node, node === range.endContainer ? range.endOffset : node.length);
    for (const rect of part.getClientRects()) found.push({ rect, node });
  }
  return found;
}

function stripsOf(range: Range): Strip[] {
  return textRects(range).filter(({ rect }) => rect.width > 0).flatMap(({ rect, node }) => {
    const block = blockOf(node);
    const row = block && rowAt(block, (rect.top + rect.bottom) / 2);
    if (!row) return [];
    const left = snap(rect.left), width = snap(rect.right) - left;
    const tails = parseFloat(getComputedStyle(node.parentElement ?? block).fontSize) * TAILS * zoomOf(block);
    // the browser rounds the height of a row by itself, not its lower edge
    const start = snap(row.top), end = start + snap(row.height), letters = snap(rect.bottom);
    const below = Math.min(end, snap(rect.bottom + tails));
    return [
      { left, width, top: start, bottom: snap(rect.top) },
      { left, width, top: letters, bottom: below, hasTails: true },
      { left, width, top: below, bottom: end },
    ].filter(({ top, bottom }) => bottom > top);
  });
}

/** the red, green and blue of a computed colour: «rgb(255, 255, 255)» */
const partsOf = (color: string): number[] => (color.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number);

/** Which blending keeps the letters on top of the selection colour; none when that would change the colour itself. */
function letterSafeBlend(selection: string, page: string): 'darken' | 'lighten' | '' {
  const pageParts = partsOf(page);
  const pairs = partsOf(selection).map((part, i) => [part, pageParts[i] ?? part] as const);
  if (pairs.every(([own, below]) => own <= below)) return 'darken';
  return pairs.every(([own, below]) => own >= below) ? 'lighten' : '';
}

export class PiecesLayer {
  private readonly layer = document.createElement('div');

  constructor(private readonly host: Element) {
    this.layer.className = 'nv-pieces-layer';
    host.append(this.layer);
  }

  draw(ranges: readonly Range[]): void {
    const origin = this.layer.getBoundingClientRect();
    const zoom = zoomOf(this.layer);
    const blend = letterSafeBlend(getComputedStyle(this.layer).color, getComputedStyle(this.host).backgroundColor);
    this.layer.replaceChildren(...ranges.flatMap(stripsOf).map(({ left, width, top, bottom, hasTails }) => {
      const strip = document.createElement('i');
      if (hasTails) strip.className = blend;
      strip.style.cssText = `left:${(left - origin.left) / zoom}px;width:${width / zoom}px;top:${(top - origin.top) / zoom}px;height:${(bottom - top) / zoom}px`;
      return strip;
    }));
  }

  remove(): void { this.layer.remove(); }
}
