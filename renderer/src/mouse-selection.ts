// Selecting with the mouse where Persian and English meet: the letters the mouse passes over stay selected.
// ProseMirror selects by itself and keeps its first guess of the starting place, which is wrong on the edge of a phrase
// (bidi-edge.ts); and a selection that goes into a phrase holds pieces of the text (pieces-selection.ts).
import { Plugin, PluginKey, TextSelection } from '@milkdown/kit/prose/state';
import type { ResolvedPos } from '@milkdown/kit/prose/model';
import type { EditorView } from '@milkdown/kit/prose/view';
import { $prose } from '@milkdown/kit/utils';
import { bidiEdgeAt, lineOf } from './bidi-edge.js';
import type { Point } from './bidi-edge.js';
import { joinPieces, phrasesAround, piecesOf, rowWithin } from './bidi-phrases.js';
import type { OpenEnd, RowOf } from './bidi-phrases.js';
import type { TextRange } from './ltr-phrases.js';
import { anchorAt, anchorBeside, headAt, isEnd, isOverPhrase, phraseOfEdge, spanOf } from './phrase-press.js';
import type { BidiEdge, PhrasePress } from './phrase-press.js';
import { PiecesSelection } from './pieces-selection.js';

interface Press extends PhrasePress {
  /** double click: words, not letters */
  byWord: boolean;
  moved: boolean;
  /** the phrase the pointer is beside, on its edge */
  headBeside: TextRange | null;
}

/** letters of one row can differ a little in height: code, bold */
const SAME_ROW = 8;

type Hit = NonNullable<ReturnType<EditorView['posAtCoords']>>;

const pointOf = (e: MouseEvent): Point => ({ left: e.clientX, top: e.clientY });
const isProse = ({ parent }: ResolvedPos): boolean => parent.isTextblock && !parent.type.spec.code;

function phraseOf(view: EditorView, edge: BidiEdge): TextRange {
  const $pos = view.state.doc.resolve(spanOf(edge)[0]);
  const start = $pos.start();
  return phraseOfEdge(edge, phrasesAround(lineOf(view, $pos), $pos.parentOffset + 1).map(([from, to]) => [from + start, to + start]));
}

/** one end of the selection, and the phrase it is beside, if any */
interface End { $pos: ResolvedPos; beside: TextRange | null }

function piecesIn(view: EditorView, from: End, to: End, open: OpenEnd): TextRange[] {
  const $inside = open === 'start' ? to.$pos : from.$pos;
  const start = $inside.start();
  if (!isProse($inside)) return [[open === 'start' ? start : from.$pos.pos, open === 'end' ? $inside.end() : to.$pos.pos]];
  const topOf = (at: number): number => view.coordsAtPos(at + start, 1).top;
  const rowOf: RowOf = (phrase, pos) => {
    const top = topOf(pos);
    return rowWithin(phrase, pos, (at) => Math.abs(topOf(at) - top) < SAME_ROW);
  };
  const end = ({ $pos, beside }: End) => ({ at: $pos.pos - start, beside: beside && ([beside[0] - start, beside[1] - start] satisfies TextRange) });
  return piecesOf(lineOf(view, $inside), end(from), end(to), rowOf, open).map(([a, b]) => [a + start, b + start]);
}

/** the stretches of text that the mouse passed over between two places */
function piecesFrom(view: EditorView, from: End, to: End): TextRange[] {
  if (from.$pos.sameParent(to.$pos)) return joinPieces(piecesIn(view, from, to, 'none'));
  const first = piecesIn(view, from, to, 'end'), last = piecesIn(view, from, to, 'start');
  return joinPieces([...first, [from.$pos.end(), to.$pos.start()], ...last]);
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
    const { press, view } = this;
    if (!press?.moved || !$anchor.parent.inlineContent || !$head.parent.inlineContent) return null;
    const { doc } = $anchor;
    const $from = press.byWord ? $anchor : doc.resolve(anchorAt(press, $anchor.pos));
    if ($from.pos === $head.pos) return null;
    const anchor: End = { $pos: $from, beside: anchorBeside(press, $anchor.pos) }, head: End = { $pos: $head, beside: press.headBeside };
    const pieces = $from.pos < $head.pos ? piecesFrom(view, anchor, head) : piecesFrom(view, head, anchor);
    const [first] = pieces;
    if (!first) return null;
    if (pieces.length > 1) return new PiecesSelection(doc, $from.pos, $head.pos, pieces);
    return $from.pos < $head.pos ? TextSelection.create(doc, first[0], first[1]) : TextSelection.create(doc, first[1], first[0]);
  }

  private readonly posAtCoords = (point: Point): Hit | null => {
    const hit = this.hitAt(point);
    const { press, view } = this;
    // a plain click keeps the browser's answer: only there is the caret drawn under the pointer
    if (!hit || !press || !(press.moved || press.byWord)) return hit;
    const edge = bidiEdgeAt(view, hit.pos, point);
    const phrase = edge && phraseOf(view, edge);
    press.overPhrase = isOverPhrase(press, hit.pos, phrase);
    const pos = !edge || !phrase ? hit.pos : press.byWord ? edge.inner : headAt(edge, phrase, press);
    press.headBeside = edge && pos === edge.outer ? phrase : null;
    return { ...hit, pos };
  };

  private readonly start = (e: MouseEvent): void => {
    this.stop();
    const { view } = this;
    if (e.button !== 0) return;
    const point = pointOf(e);
    const hit = this.hitAt(point);
    if (!hit) return;
    const anchor = e.shiftKey ? view.state.selection.anchor : hit.pos;
    if (!e.shiftKey) this.lastEdge = bidiEdgeAt(view, hit.pos, point);
    const edge = this.lastEdge && isEnd(anchor, this.lastEdge) ? this.lastEdge : null;
    const phrase = edge && phraseOf(view, edge);
    this.press = { anchor, edge, phrase, byWord: e.detail > 1, extending: e.shiftKey, moved: e.shiftKey, overPhrase: false, headBeside: null };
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

/** Milkdown plugin: the selection holds the letters the mouse passed over, also where the direction changes */
export const mouseSelection = $prose(() => {
  let current: MouseSelection | null = null;
  return new Plugin({
    key: new PluginKey('nv-mouse-selection'),
    view: (view) => (current = new MouseSelection(view)),
    props: { createSelectionBetween: (_view, $anchor, $head) => current?.selectionBetween($anchor, $head) ?? null },
  });
});
