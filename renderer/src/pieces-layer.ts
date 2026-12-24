// A CSS highlight is only as tall as its letters, while the browser's own selection fills the whole row.
// These strips fill the rest of the row above and below the pieces of a selection (pieces-selection.ts).

interface Strip { left: number; width: number; top: number; bottom: number }

/** a row can hold smaller letters (code) and still belongs to the same grid of rows */
const EVEN_ROWS = 0.05;

/** how far below the letters the underline of ::highlight(nv-pieces) is relied on (style.css), in font sizes */
const TAILS = 0.2;

/** whole pixels of the screen, as the browser paints a selection (at 125% these are not whole CSS pixels) */
const snap = (at: number): number => Math.round(at * devicePixelRatio) / devicePixelRatio;

const blockOf = (node: Node): Element | null => (node instanceof Element ? node : node.parentElement)?.closest('p, h1, h2, h3, h4, h5, h6') ?? null;

/** The top of the row that holds `middle`, and its height. */
function rowAt(block: Element, middle: number): { top: number; height: number } | null {
  const style = getComputedStyle(block);
  const height = parseFloat(style.lineHeight);
  if (!height) return null;
  const box = block.getBoundingClientRect();
  const first = box.top + parseFloat(style.paddingTop) + parseFloat(style.borderTopWidth);
  const last = box.bottom - parseFloat(style.paddingBottom) - parseFloat(style.borderBottomWidth);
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
    // code has its own font, whose tails stay inside the letters' box
    const tails = node.parentElement?.closest('code') ? 0 : parseFloat(getComputedStyle(node.parentElement ?? block).fontSize) * TAILS;
    const end = snap(row.top + row.height), letters = snap(rect.bottom);
    const below = snap(rect.bottom + Math.min(tails, (end - rect.bottom) / 2));
    return [
      { left, width, top: snap(row.top), bottom: snap(rect.top) },
      { left, width, top: below, bottom: end },
      // the underline fades over the last pixel at its ends
      { left, width: 1, top: letters, bottom: below },
      { left: left + width - 1, width: 1, top: letters, bottom: below },
    ].filter(({ top, bottom }) => bottom > top);
  });
}

export class PiecesLayer {
  private readonly layer = document.createElement('div');

  constructor(host: Element) {
    this.layer.className = 'nv-pieces-layer';
    host.append(this.layer);
  }

  draw(ranges: readonly Range[]): void {
    const origin = this.layer.getBoundingClientRect();
    this.layer.replaceChildren(...ranges.flatMap(stripsOf).map(({ left, width, top, bottom }) => {
      const strip = document.createElement('i');
      strip.style.cssText = `left:${left - origin.left}px;width:${width}px;top:${top - origin.top}px;height:${bottom - top}px`;
      return strip;
    }));
  }

  remove(): void { this.layer.remove(); }
}
