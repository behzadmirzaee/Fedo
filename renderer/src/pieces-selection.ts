// A selection made of several pieces of the text that stand side by side on the screen (bidi-phrases.ts).
// Bold, delete, copy and typing work on every piece. The browser can only draw one stretch, so its own drawing is
// hidden and the pieces are painted with the CSS Custom Highlight API, which leaves the document's elements alone.
import { Plugin, PluginKey, SelectionRange, TextSelection } from '@milkdown/kit/prose/state';
import type { EditorState, Selection, Transaction } from '@milkdown/kit/prose/state';
import { Slice } from '@milkdown/kit/prose/model';
import type { Node as ProseNode, ResolvedPos } from '@milkdown/kit/prose/model';
import { Transform } from '@milkdown/kit/prose/transform';
import type { Mappable } from '@milkdown/kit/prose/transform';
import type { EditorView } from '@milkdown/kit/prose/view';
import { $prose } from '@milkdown/kit/utils';
import { joinPieces } from './bidi-phrases.js';
import type { TextRange } from './ltr-phrases.js';
import { PiecesLayer } from './pieces-layer.js';

const HIGHLIGHT = 'nv-pieces';

export class PiecesSelection extends TextSelection {
  constructor(doc: ProseNode, anchor: number, head: number, readonly pieces: readonly TextRange[]) {
    super(doc.resolve(anchor), doc.resolve(head));
    this.ranges = pieces.map(([from, to]) => new SelectionRange(doc.resolve(from), doc.resolve(to)));
    this.visible = false;
  }

  /** `from` and `to` are the ends of the whole selection, gaps included: tools that know one stretch stay in bounds */
  override get $from(): ResolvedPos { return this.$anchor.doc.resolve(this.pieces[0]?.[0] ?? this.$anchor.pos); }
  override get $to(): ResolvedPos { return this.$anchor.doc.resolve(this.pieces.at(-1)?.[1] ?? this.$head.pos); }

  override content(): Slice {
    const { doc } = this.$anchor;
    const [first, ...rest] = this.pieces;
    if (!first) return Slice.empty;
    const kept = new Transform(doc);
    let end = first[1];
    for (const [from, to] of rest) {
      kept.delete(kept.mapping.map(end), kept.mapping.map(from));
      end = to;
    }
    return kept.doc.slice(first[0], kept.mapping.map(end), true);
  }

  override map(doc: ProseNode, mapping: Mappable): Selection {
    const pieces = joinPieces(this.pieces.map(([from, to]): TextRange => [mapping.map(from, 1), mapping.map(to, -1)]));
    if (pieces.length < 2) return super.map(doc, mapping);
    return new PiecesSelection(doc, mapping.map(this.anchor), mapping.map(this.head), pieces);
  }

  override eq(other: Selection): boolean {
    return other instanceof PiecesSelection && other.anchor === this.anchor && other.head === this.head
      && other.pieces.join() === this.pieces.join();
  }
}

/** The stretches of text a selection holds: one, or the pieces of a selection that crosses a change of direction. */
export const rangesOf = (selection: Selection): TextRange[] => selection.ranges.map(({ $from, $to }) => [$from.pos, $to.pos]);

/** The selected text; pieces follow each other in the order of the text. */
export const selectedTextOf = ({ doc, selection }: EditorState, blockEnd: string, leaf: string): string =>
  rangesOf(selection).map(([from, to]) => doc.textBetween(from, to, blockEnd, leaf)).join('');

/** For tools that rewrite one stretch of text: a selection in pieces grows over the gaps between them. */
export function closeGaps(view: EditorView): void {
  const { doc, selection, tr } = view.state;
  if (selection instanceof PiecesSelection) view.dispatch(tr.setSelection(TextSelection.create(doc, selection.from, selection.to)));
}

/** toolbar buttons and keys whose commands only know one stretch: inline code, formula, link */
const ONE_STRETCH_BUTTONS = '[data-toolbar-item="code"], [data-toolbar-item="latex"], [data-toolbar-item="link"]';
const ONE_STRETCH_KEYS: readonly string[] = ['KeyE', 'KeyK'];

const typed = (tr: Transaction, text: string): Transaction => tr.replaceSelectionWith(tr.doc.type.schema.text(text), true).scrollIntoView();

class PieceMarks {
  private drawn: Range[] = [];
  private readonly layer: PiecesLayer;
  /** the text moved without a change in the document: another window size, zoom, a wide table scrolled */
  private readonly redraw = (): void => { if (this.drawn.length) this.layer.draw(this.drawn); };
  private readonly resized = new ResizeObserver(this.redraw);

  constructor(private readonly view: EditorView) {
    this.layer = new PiecesLayer(view.dom.parentElement ?? view.dom);
    this.draw();
    this.resized.observe(view.dom);
    view.dom.addEventListener('scroll', this.redraw, true);
    document.addEventListener('pointerdown', this.beforeButton, true);
  }

  update(view: EditorView, before: EditorState): void {
    if (view.state.selection !== before.selection || view.state.doc !== before.doc) this.draw();
  }

  destroy(): void {
    this.clear();
    this.layer.remove();
    this.resized.disconnect();
    this.view.dom.removeEventListener('scroll', this.redraw, true);
    document.removeEventListener('pointerdown', this.beforeButton, true);
  }

  private readonly beforeButton = (e: Event): void => {
    if (e.target instanceof Element && e.target.closest(ONE_STRETCH_BUTTONS)) closeGaps(this.view);
  };

  private clear(): void {
    const all = CSS.highlights.get(HIGHLIGHT);
    this.drawn.forEach((range) => all?.delete(range));
    if (this.drawn.length) this.layer.draw([]);
    this.drawn = [];
  }

  private draw(): void {
    this.clear();
    const { selection } = this.view.state;
    if (!(selection instanceof PiecesSelection)) return;
    const all = CSS.highlights.get(HIGHLIGHT) ?? new Highlight();
    CSS.highlights.set(HIGHLIGHT, all);
    this.drawn = selection.pieces.map(([from, to]) => {
      const start = this.view.domAtPos(from, 1), end = this.view.domAtPos(to, -1);
      const range = document.createRange();
      range.setStart(start.node, start.offset);
      range.setEnd(end.node, end.offset);
      return range;
    });
    for (const range of this.drawn) all.add(range);
    this.layer.draw(this.drawn);
  }
}

/** Milkdown plugin: draws a selection in pieces, and types over all of it. */
export const piecesSelection = $prose(() => new Plugin({
  key: new PluginKey('nv-pieces'),
  view: (view) => new PieceMarks(view),
  props: {
    handleKeyDown(view, event) {
      if ((event.ctrlKey || event.metaKey) && ONE_STRETCH_KEYS.includes(event.code)) closeGaps(view);
      return false;
    },
    handleKeyPress(view, event) {
      if (!(view.state.selection instanceof PiecesSelection) || !view.editable || event.ctrlKey || event.metaKey || event.key.length !== 1) return false;
      view.dispatch(typed(view.state.tr, event.key));
      return true;
    },
    handleDOMEvents: {
      beforeinput(view, event) {
        if (!(view.state.selection instanceof PiecesSelection) || !view.editable || event.inputType !== 'insertText' || !event.data) return false;
        event.preventDefault();
        view.dispatch(typed(view.state.tr, event.data));
        return true;
      },
      compositionstart(view) {
        if (view.state.selection instanceof PiecesSelection && view.editable) view.dispatch(view.state.tr.deleteSelection());
        return false;
      },
    },
  },
}));
