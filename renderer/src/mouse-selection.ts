// Selecting with the mouse where Persian and English meet. The browser moves the start of a selection to the right end
// of a phrase once it sees which way the mouse goes; ProseMirror selects by itself and keeps the first guess.
import { Plugin, PluginKey, TextSelection } from '@milkdown/kit/prose/state';
import type { ResolvedPos } from '@milkdown/kit/prose/model';
import type { EditorView } from '@milkdown/kit/prose/view';
import { $prose } from '@milkdown/kit/utils';
import { bidiEdgeAt } from './bidi-edge.js';
import type { BidiEdge, Point } from './bidi-edge.js';

interface Press {
  /** where the selection starts, and its two meanings when that is the edge of a phrase */
  anchor: number;
  edge: BidiEdge | null;
  /** double click: words, not letters */
  byWord: boolean;
  extending: boolean;
  moved: boolean;
  /** the pointer is over the phrase the selection started on */
  overPhrase: boolean;
}

type Hit = NonNullable<ReturnType<EditorView['posAtCoords']>>;

const pointOf = (e: MouseEvent): Point => ({ left: e.clientX, top: e.clientY });
const isInside = (pos: number, { inner, outer }: BidiEdge): boolean => pos > Math.min(inner, outer) && pos < Math.max(inner, outer);
const isEnd = (pos: number, { inner, outer }: BidiEdge): boolean => pos === inner || pos === outer;
const isSamePhrase = (a: BidiEdge, b: BidiEdge): boolean => isEnd(a.inner, b) && isEnd(a.outer, b);

/** where the selection ends when the pointer is on the edge of a phrase */
function headAt(edge: BidiEdge, press: Press): number {
  if (press.overPhrase || isInside(press.anchor, edge)) return edge.inner;
  if (press.extending && !press.edge && press.anchor === edge.outer) return edge.inner;
  return edge.outer;
}

class MouseSelection {
  private press: Press | null = null;
  /** the last press on an edge: Shift + click goes on from it */
  private lastEdge: BidiEdge | null = null;
  private readonly hitAt: (point: Point) => Hit | null;

  constructor(private readonly view: EditorView) {
    this.hitAt = view.posAtCoords.bind(view);
    view.posAtCoords = this.posAtCoords;
    view.dom.addEventListener('mousedown', this.start, true);
  }

  destroy(): void {
    this.view.posAtCoords = this.hitAt;
    this.view.dom.removeEventListener('mousedown', this.start, true);
    this.stop();
  }

  update(_view: EditorView, before: EditorView['state']): void {
    if (!before.doc.eq(this.view.state.doc)) this.lastEdge = null;
  }

  selectionBetween($anchor: ResolvedPos, $head: ResolvedPos): TextSelection | null {
    const { press } = this;
    if (!press?.edge || !press.moved || !isEnd($anchor.pos, press.edge)) return null;
    const anchor = press.overPhrase ? press.edge.inner : press.edge.outer;
    if ($anchor.pos === anchor || !$head.parent.inlineContent) return null;
    return TextSelection.create($anchor.doc, anchor, $head.pos);
  }

  private readonly posAtCoords = (point: Point): Hit | null => {
    const hit = this.hitAt(point);
    const { press } = this;
    // a plain click keeps the browser's answer: only there is the caret drawn under the pointer
    if (!hit || !press || !(press.moved || press.byWord)) return hit;
    const edge = bidiEdgeAt(this.view, hit.pos, point);
    if (press.edge) press.overPhrase = edge ? isSamePhrase(edge, press.edge) : isInside(hit.pos, press.edge);
    if (!edge) return hit;
    return { ...hit, pos: press.byWord ? edge.inner : headAt(edge, press) };
  };

  private readonly start = (e: MouseEvent): void => {
    this.stop();
    const { view } = this;
    if (e.button !== 0 || !view.editable) return;
    const point = pointOf(e);
    const hit = this.hitAt(point);
    if (!hit) return;
    const anchor = e.shiftKey ? view.state.selection.anchor : hit.pos;
    if (!e.shiftKey) this.lastEdge = bidiEdgeAt(view, hit.pos, point);
    const edge = this.lastEdge && isEnd(anchor, this.lastEdge) ? this.lastEdge : null;
    this.press = { anchor, edge, byWord: e.detail > 1, extending: e.shiftKey, moved: e.shiftKey, overPhrase: false };
    window.addEventListener('mousemove', this.noteMove, true);
    window.addEventListener('mousemove', this.finishMove);
    window.addEventListener('mouseup', this.stop);
  };

  private readonly noteMove = (e: MouseEvent): void => {
    if (e.buttons === 0) { this.stop(); return; }
    if (this.press) this.press.moved = true;
  };

  /** ProseMirror skips a move that lands on the number it started from: a quick sweep from one end of a phrase to the other */
  private readonly finishMove = (e: MouseEvent): void => {
    const { view, press } = this;
    if (!press?.edge || press.byWord || !view.state.selection.empty) return;
    const head = this.posAtCoords(pointOf(e))?.pos;
    if (head !== press.edge.outer || !press.overPhrase) return;
    const { doc, tr } = view.state;
    view.dispatch(tr.setSelection(TextSelection.create(doc, press.edge.inner, head)).setMeta('pointer', true));
  };

  private readonly stop = (): void => {
    this.press = null;
    window.removeEventListener('mousemove', this.noteMove, true);
    window.removeEventListener('mousemove', this.finishMove);
    window.removeEventListener('mouseup', this.stop);
  };
}

/** Milkdown plugin: a selection starts and ends at the letter under the mouse, also where the direction changes */
export const mouseSelection = $prose(() => {
  let current: MouseSelection | null = null;
  return new Plugin({
    key: new PluginKey('nv-mouse-selection'),
    view: (view) => (current = new MouseSelection(view)),
    props: { createSelectionBetween: (_view, $anchor, $head) => current?.selectionBetween($anchor, $head) ?? null },
  });
});
