// Selecting with the mouse where Persian and English meet: the letters the mouse passes over stay selected.
// ProseMirror selects by itself and keeps its first guess of the starting place, which is wrong on the edge of a phrase
// (bidi-edge.ts); and a selection that leaves a phrase takes the whole of it (bidi-phrases.ts).
import { Plugin, PluginKey, TextSelection } from '@milkdown/kit/prose/state';
import type { ResolvedPos } from '@milkdown/kit/prose/model';
import type { EditorView } from '@milkdown/kit/prose/view';
import { $prose } from '@milkdown/kit/utils';
import { bidiEdgeAt, lineOf } from './bidi-edge.js';
import type { Point } from './bidi-edge.js';
import { phrasesAround, wholePhraseEnd, wholePhraseOut } from './bidi-phrases.js';
import type { TextRange } from './ltr-phrases.js';
import { anchorAt, headAt, isEnd, isOverPhrase, phraseOfEdge, spanOf } from './phrase-press.js';
import type { BidiEdge, PhrasePress } from './phrase-press.js';

interface Press extends PhrasePress {
  /** double click: words, not letters */
  byWord: boolean;
  moved: boolean;
}

type Hit = NonNullable<ReturnType<EditorView['posAtCoords']>>;

const pointOf = (e: MouseEvent): Point => ({ left: e.clientX, top: e.clientY });
const isProse = ({ parent }: ResolvedPos): boolean => parent.isTextblock && !parent.type.spec.code;

function phraseOf(view: EditorView, edge: BidiEdge): TextRange {
  const $pos = view.state.doc.resolve(spanOf(edge)[0]);
  const start = $pos.start();
  return phraseOfEdge(edge, phrasesAround(lineOf(view, $pos), $pos.parentOffset + 1).map(([from, to]) => [from + start, to + start]));
}

/** `$pos`, moved to the end of a phrase that the selection only touches a part of */
function wholeEnd(view: EditorView, $pos: ResolvedPos, $other: ResolvedPos): number {
  if (!isProse($pos)) return $pos.pos;
  const line = lineOf(view, $pos);
  const start = $pos.start();
  if ($pos.sameParent($other)) return start + wholePhraseEnd(line, $pos.parentOffset, $other.parentOffset);
  return start + wholePhraseOut(line, $pos.parentOffset, $pos.pos < $other.pos ? 'forward' : 'back');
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
    return TextSelection.create(doc, wholeEnd(view, $from, $head), wholeEnd(view, $head, $from));
  }

  private readonly posAtCoords = (point: Point): Hit | null => {
    const hit = this.hitAt(point);
    const { press, view } = this;
    // a plain click keeps the browser's answer: only there is the caret drawn under the pointer
    if (!hit || !press || !(press.moved || press.byWord)) return hit;
    const edge = bidiEdgeAt(view, hit.pos, point);
    const phrase = edge && phraseOf(view, edge);
    press.overPhrase = isOverPhrase(press, hit.pos, phrase);
    if (!edge || !phrase) return hit;
    return { ...hit, pos: press.byWord ? edge.inner : headAt(edge, phrase, press) };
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
    this.press = { anchor, edge, phrase, byWord: e.detail > 1, extending: e.shiftKey, moved: e.shiftKey, overPhrase: false };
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
