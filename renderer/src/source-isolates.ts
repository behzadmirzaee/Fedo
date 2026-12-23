// Order inside a line of the source view and of code blocks: English phrases in Persian lines, Persian text in lines of code.
import { Prec } from '@codemirror/state';
import { Decoration, Direction, EditorView, ViewPlugin } from '@codemirror/view';
import type { DecorationSet, PluginValue, ViewUpdate } from '@codemirror/view';
import { persianInCode } from './code-text.js';
import { codeSpansInSource, ltrRanges, ltrRangesInSource } from './ltr-phrases.js';
import type { TextRange } from './ltr-phrases.js';
import { dirOfCode, dirOfPlainLine, dirOfText } from './text-direction.js';

const ltrPiece = Decoration.mark({ class: 'nv-cm-ltr', bidiIsolate: Direction.LTR });
const rtlPiece = Decoration.mark({ class: 'nv-cm-rtl', bidiIsolate: Direction.RTL });

/** what the lines are: raw Markdown, plain text (a `text` block), or code, which always starts from the left */
type LineKind = 'markdown' | 'text' | 'code';
const lineKind = (view: EditorView): LineKind => {
  const block = view.dom.closest<HTMLElement>('.milkdown-code-block');
  if (!block) return 'markdown';
  const { kind } = block.dataset;
  return kind && kind !== 'text' ? 'code' : 'text';
};

/** the Persian pieces of a left-to-right line, and the English phrases of the Persian ones */
interface Pieces { rtl: TextRange[]; ltr: TextRange[] }

function piecesOf(line: string, kind: LineKind): Pieces {
  if (kind === 'text' && dirOfPlainLine(line) === 'rtl') return { rtl: [], ltr: ltrRanges(line) };
  if (kind === 'markdown' && dirOfText(line.replace(/`[^`]*`/g, '')) === 'rtl') return { rtl: [], ltr: ltrRangesInSource(line) };
  const rtl = kind !== 'markdown' ? persianInCode(line) : codeSpansInSource(line).filter(([a, b]) => dirOfCode(line.slice(a, b)) === 'rtl');
  return { rtl, ltr: rtl.flatMap(([from, to]) => ltrRanges(line.slice(from, to)).map(([a, b]): TextRange => [from + a, from + b])) };
}

function build(view: EditorView, kind: LineKind): { outer: DecorationSet; inner: DecorationSet } {
  const outer = [], inner = [];
  for (const { from, to } of view.visibleRanges) {
    for (let pos = from; pos <= to;) {
      const line = view.state.doc.lineAt(pos);
      const { rtl, ltr } = piecesOf(line.text, kind);
      for (const [a, b] of rtl) outer.push(rtlPiece.range(line.from + a, line.from + b));
      for (const [a, b] of ltr) inner.push(ltrPiece.range(line.from + a, line.from + b));
      pos = line.to + 1;
    }
  }
  return { outer: Decoration.set(outer), inner: Decoration.set(inner) };
}

class Isolates implements PluginValue {
  outer: DecorationSet;
  inner: DecorationSet;
  private kind: LineKind;
  constructor(view: EditorView) {
    this.kind = lineKind(view);
    ({ outer: this.outer, inner: this.inner } = build(view, this.kind));
  }
  update(u: ViewUpdate) {
    // a block's kind follows its language, and is unknown until the block is on the page
    const kind = lineKind(u.view);
    if (!u.docChanged && !u.viewportChanged && kind === this.kind) return;
    this.kind = kind;
    ({ outer: this.outer, inner: this.inner } = build(u.view, kind));
  }
}

/** CodeMirror extension; the ranges also steer the caret through the phrase. */
export const sourceIsolates = ViewPlugin.fromClass(Isolates, {
  provide: (plugin) => (['inner', 'outer'] as const).map((side) => {
    const ranges = (view: EditorView): DecorationSet => view.plugin(plugin)?.[side] ?? Decoration.none;
    // lowest precedence = outermost element, so syntax colours don't cut a phrase into several isolates
    return Prec.lowest([EditorView.decorations.of(ranges), EditorView.bidiIsolatedRanges.of(ranges)]);
  }),
});
