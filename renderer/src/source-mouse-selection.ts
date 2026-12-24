// The mouse selection of mouse-selection.ts, for the source view and the text blocks (CodeMirror).
import { EditorSelection, EditorState } from '@codemirror/state';
import type { Extension, Transaction, TransactionSpec } from '@codemirror/state';
import { Direction, EditorView } from '@codemirror/view';
import { phrasesAround, phrasesBeside, wholePhraseEnd, wholePhraseOut } from './bidi-phrases.js';
import type { BidiLine } from './bidi-phrases.js';
import type { TextRange } from './ltr-phrases.js';
import { anchorAt, headAt, isOverPhrase, phraseOfEdge, spanOf } from './phrase-press.js';
import type { BidiEdge, PhrasePress } from './phrase-press.js';

interface Point { x: number; y: number }
interface Press extends PhrasePress { view: EditorView; point: Point; moved: boolean }

/** one mouse, so one press at a time in all the editors of the window */
let press: Press | null = null;

interface Place { line: BidiLine; start: number }

function placeOf(view: EditorView, pos: number): Place {
  const { from, text } = view.state.doc.lineAt(pos);
  const base = view.textDirectionAt(from) === Direction.RTL ? 1 : 0;
  const levels = new Array<number>(text.length).fill(base);
  for (const span of view.bidiSpans(view.state.doc.lineAt(pos))) levels.fill(span.level, span.from, span.to);
  return { line: { text, base, levels }, start: from };
}

const inDoc = (start: number) => ([from, to]: TextRange): TextRange => [from + start, to + start];

/** Both meanings of `pos` when the pointer is on the edge of a phrase: at which end of the phrase it is, the screen tells. */
function edgeAt(view: EditorView, pos: number, { x, y }: Point): { edge: BidiEdge; phrase: TextRange } | null {
  const { line, start } = placeOf(view, pos);
  const away = (at: number, side: -1 | 1): number => {
    const rect = view.coordsAtPos(at, side);
    return rect ? Math.abs(rect.left - x) + (y < rect.top || y > rect.bottom ? view.dom.clientWidth : 0) : Infinity;
  };
  const edges = phrasesBeside(line, pos - start).map(inDoc(start)).flatMap(([from, to]) => [
    { edge: { inner: from, outer: to }, far: away(from, 1) },
    { edge: { inner: to, outer: from }, far: away(to, -1) },
  ]);
  const nearest = edges.reduce<(typeof edges)[number] | null>((best, one) => (!best || one.far < best.far ? one : best), null);
  if (!nearest) return null;
  const { edge } = nearest;
  return { edge, phrase: phraseOfEdge(edge, phrasesAround(line, spanOf(edge)[0] - start + 1).map(inDoc(start))) };
}

function wholeEnd(view: EditorView, pos: number, other: number): number {
  const { line, start } = placeOf(view, pos);
  const at = pos - start;
  if (other >= start && other <= start + line.text.length) return start + wholePhraseEnd(line, at, other - start);
  return start + wholePhraseOut(line, at, pos < other ? 'forward' : 'back');
}

function corrected(tr: Transaction): TransactionSpec | null {
  if (!press?.moved || !tr.selection || !tr.isUserEvent('select.pointer') || tr.startState !== press.view.state) return null;
  const { main, ranges } = tr.selection;
  if (ranges.length > 1) return null;
  const { view, point } = press;
  const found = edgeAt(view, main.head, point);
  press.overPhrase = isOverPhrase(press, main.head, found?.phrase ?? null);
  const anchor = anchorAt(press, main.anchor);
  const head = found ? headAt(found.edge, found.phrase, press) : main.head;
  const range = anchor === head ? EditorSelection.cursor(head)
    : EditorSelection.range(wholeEnd(view, anchor, head), wholeEnd(view, head, anchor));
  return range.eq(main) ? null : { selection: EditorSelection.create([range]) };
}

const pointOf = (e: MouseEvent): Point => ({ x: e.clientX, y: e.clientY });
function follow(e: MouseEvent): void {
  if (e.buttons === 0) release();
  else if (press) { press.point = pointOf(e); press.moved = true; }
}
function release(): void {
  press = null;
  window.removeEventListener('mousemove', follow, true);
}

function begin(e: MouseEvent, view: EditorView): void {
  release();
  // words and lines (a double or triple click) and several carets keep CodeMirror's own way
  if (e.button !== 0 || e.detail > 1 || e.altKey || e.ctrlKey || e.metaKey) return;
  const point = pointOf(e);
  const anchor = e.shiftKey ? view.state.selection.main.anchor : view.posAtCoords(point, false);
  const found = e.shiftKey ? null : edgeAt(view, anchor, point);
  press = { view, point, anchor, edge: found?.edge ?? null, phrase: found?.phrase ?? null, extending: e.shiftKey, moved: e.shiftKey, overPhrase: false };
  window.addEventListener('mousemove', follow, true);
  // CodeMirror still selects on the release itself
  window.addEventListener('mouseup', () => setTimeout(release, 0), { once: true });
}

/** CodeMirror extension: the selection holds the letters the mouse passed over, also where the direction changes. */
export const sourceMouseSelection: Extension = [
  EditorView.domEventHandlers({ mousedown: (e, view) => { begin(e, view); return false; } }),
  EditorState.transactionFilter.of((tr) => {
    const fix = corrected(tr);
    return fix ? [tr, fix] : tr;
  }),
];
