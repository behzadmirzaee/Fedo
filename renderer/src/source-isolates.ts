// English phrases inside Persian lines of the source view and of text blocks keep their own order.
import { Prec } from '@codemirror/state';
import { Decoration, Direction, EditorView, ViewPlugin } from '@codemirror/view';
import type { DecorationSet, ViewUpdate } from '@codemirror/view';
import { ltrRangesInSource } from './ltr-phrases.js';

const isolate = Decoration.mark({ class: 'nv-cm-ltr', bidiIsolate: Direction.LTR });

function build(view: EditorView): DecorationSet {
  const out = [];
  for (const { from, to } of view.visibleRanges) {
    for (let pos = from; pos <= to;) {
      const line = view.state.doc.lineAt(pos);
      for (const [a, b] of ltrRangesInSource(line.text)) out.push(isolate.range(line.from + a, line.from + b));
      pos = line.to + 1;
    }
  }
  return Decoration.set(out);
}

/** CodeMirror extension; the ranges also steer the caret through the phrase. */
export const sourceIsolates = ViewPlugin.fromClass(class {
  decorations: DecorationSet;
  constructor(view: EditorView) { this.decorations = build(view); }
  update(u: ViewUpdate) { if (u.docChanged || u.viewportChanged) this.decorations = build(u.view); }
}, {
  provide: (plugin) => {
    const ranges = (view: EditorView): DecorationSet => view.plugin(plugin)?.decorations ?? Decoration.none;
    // lowest precedence = outermost element, so syntax colours don't cut a phrase into several isolates
    return Prec.lowest([EditorView.decorations.of(ranges), EditorView.bidiIsolatedRanges.of(ranges)]);
  },
});
