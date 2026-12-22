// A wavy line under the faulty part of a code block's source.
import { StateEffect, StateField } from '@codemirror/state';
import { Decoration, EditorView } from '@codemirror/view';
import type { DecorationSet } from '@codemirror/view';
import type { ErrorSpan } from './block-errors.js';

const setSpan = StateEffect.define<ErrorSpan | null>();
const WAVE = Decoration.mark({ class: 'nv-err-wave' });

export const errorMark = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(marks, tr) {
    let next = tr.docChanged ? marks.map(tr.changes) : marks;
    for (const e of tr.effects) if (e.is(setSpan)) next = e.value && e.value.to > e.value.from ? Decoration.set([WAVE.range(e.value.from, e.value.to)]) : Decoration.none;
    return next;
  },
  provide: (field) => EditorView.decorations.from(field),
});

export function markError(view: EditorView, span: ErrorSpan | null): void {
  const max = view.state.doc.length;
  const inside = span && span.from < max ? { from: span.from, to: Math.min(span.to, max) } : null;
  if (!inside && !view.state.field(errorMark, false)?.size) return;
  view.dispatch({ effects: setSpan.of(inside) });
}
