// The mouse selection of mouse-selection.ts, for the source view and the text blocks (CodeMirror).
import { Annotation, EditorSelection, EditorState, Prec } from '@codemirror/state';
import type { Extension, Transaction, TransactionSpec } from '@codemirror/state';
import { Direction, EditorView } from '@codemirror/view';
import { joinPieces, phrasesAround, phrasesBeside, piecesOf, rowWithin } from './bidi-phrases.js';
import type { BidiLine, OpenEnd, RowOf } from './bidi-phrases.js';
import type { TextRange } from './ltr-phrases.js';
import { anchorAt, anchorBeside, headAt, isOverPhrase, phraseOfEdge, spanOf } from './phrase-press.js';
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

/** one end of the selection, and the phrase it is beside, if any */
interface End { pos: number; beside: TextRange | null }

function piecesIn(view: EditorView, from: End, to: End, open: OpenEnd): TextRange[] {
  const { line, start } = placeOf(view, open === 'start' ? to.pos : from.pos);
  const topOf = (at: number): number | undefined => view.coordsAtPos(at + start, 1)?.top;
  const rowOf: RowOf = (phrase, pos) => {
    const top = topOf(pos);
    return rowWithin(phrase, pos, (at) => topOf(at) === top);
  };
  const end = ({ pos, beside }: End) => ({ at: pos - start, beside: beside && ([beside[0] - start, beside[1] - start] satisfies TextRange) });
  return piecesOf(line, end(from), end(to), rowOf, open).map(inDoc(start));
}

/** the stretches of text that the mouse passed over between two places */
function piecesFrom(view: EditorView, from: End, to: End): TextRange[] {
  const { doc } = view.state;
  const first = doc.lineAt(from.pos), last = doc.lineAt(to.pos);
  if (first.number === last.number) return joinPieces(piecesIn(view, from, to, 'none'));
  return joinPieces([...piecesIn(view, from, to, 'end'), [first.to, last.from], ...piecesIn(view, from, to, 'start')]);
}

const inPieces = Annotation.define<boolean>();

function corrected(tr: Transaction): TransactionSpec | null {
  if (!press?.moved || !tr.selection || !tr.isUserEvent('select.pointer') || tr.startState !== press.view.state) return null;
  const { anchor: pressed, head: under } = tr.selection.main;
  const { view, point } = press;
  const found = edgeAt(view, under, point);
  press.overPhrase = isOverPhrase(press, under, found?.phrase ?? null);
  const anchor = anchorAt(press, pressed);
  const head = found ? headAt(found.edge, found.phrase, press) : under;
  if (anchor === head) return { selection: EditorSelection.cursor(head) };
  const ends = [
    { pos: anchor, beside: anchorBeside(press, pressed) },
    { pos: head, beside: found && head === found.edge.outer ? found.phrase : null },
  ] as const;
  const pieces = anchor < head ? piecesFrom(view, ends[0], ends[1]) : piecesFrom(view, ends[1], ends[0]);
  if (!pieces.length) return null;
  // the caret is drawn where the mouse is: at the end of the piece that touches it
  const ranges = pieces.map(([from, to]) => (from === head ? EditorSelection.range(to, from) : EditorSelection.range(from, to)));
  const main = Math.max(0, ranges.findIndex((range) => range.head === head));
  return { selection: EditorSelection.create(ranges, main), annotations: inPieces.of(true) };
}

const hasPieces = (state: EditorState): boolean => state.selection.ranges.length > 1;
/** The selected text of a source view; pieces follow each other in the order of the text. */
export const sourceSelectionText = (state: EditorState): string => state.selection.ranges.map(({ from, to }) => state.sliceDoc(from, to)).join('');

/** What is typed or pasted over the pieces takes the place of the first one; the others just go. */
const overPieces = (state: EditorState, insert: string, userEvent: string): TransactionSpec => {
  const changes = state.changes(state.selection.ranges.map(({ from, to }, i) => ({ from, to, insert: i ? '' : insert })));
  const [first] = state.selection.ranges;
  return { changes, selection: { anchor: (first?.from ?? 0) + state.toText(insert).length }, userEvent, scrollIntoView: true };
};

function copyPieces(e: ClipboardEvent, view: EditorView): boolean {
  if (!hasPieces(view.state) || !e.clipboardData) return false;
  e.preventDefault();
  e.clipboardData.setData('text/plain', sourceSelectionText(view.state));
  if (e.type === 'cut' && !view.state.readOnly) view.dispatch(overPieces(view.state, '', 'delete.cut'));
  return true;
}

function pasteOverPieces(e: ClipboardEvent, view: EditorView): boolean {
  if (!hasPieces(view.state) || view.state.readOnly || !e.clipboardData) return false;
  e.preventDefault();
  view.dispatch(overPieces(view.state, e.clipboardData.getData('text/plain'), 'input.paste'));
  return true;
}

function keyOverPieces(e: KeyboardEvent, view: EditorView): boolean {
  if (!hasPieces(view.state) || view.state.readOnly || !['Enter', 'Backspace', 'Delete'].includes(e.key)) return false;
  e.preventDefault();
  view.dispatch(e.key === 'Enter' ? overPieces(view.state, '\n', 'input') : overPieces(view.state, '', 'delete.selection'));
  return true;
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
  EditorView.domEventHandlers({
    mousedown: (e, view) => { begin(e, view); return false; },
    copy: copyPieces,
    cut: copyPieces,
    paste: pasteOverPieces,
  }),
  // before the editor's own keys, which would act once for every piece
  Prec.highest(EditorView.domEventHandlers({ keydown: keyOverPieces })),
  EditorView.inputHandler.of((view, _from, _to, text) => {
    if (!hasPieces(view.state)) return false;
    view.dispatch(overPieces(view.state, text, 'input.type'));
    return true;
  }),
  // pieces need several ranges; several carets stay off, as before
  EditorState.allowMultipleSelections.of(true),
  EditorView.clickAddsSelectionRange.of(() => false),
  EditorState.transactionFilter.of((tr) => {
    const fix = corrected(tr);
    if (fix) return [tr, fix];
    return tr.selection && tr.selection.ranges.length > 1 && !tr.annotation(inPieces) ? [tr, { selection: tr.selection.asSingle() }] : tr;
  }),
];
