// Front matter lives on the ProseMirror document as an attribute, so its edits share the editor's
// undo history, and the properties box is redrawn whenever that attribute changes.
import { $node, $prose } from '@milkdown/kit/utils';
import { nodesCtx } from '@milkdown/kit/core';
import { Plugin, PluginKey, type EditorState } from '@milkdown/kit/prose/state';
import { closeHistory, undo, redo } from '@milkdown/kit/prose/history';
import type { EditorView } from '@milkdown/kit/prose/view';
import type { NodeSchema } from '@milkdown/kit/transformer';
import { frontMatterBox, type FrontMatterFocus } from './front-matter-box.js';

const ATTR = 'frontMatter';

/** The front matter text of the current document ('' when there is none) */
export function docFrontMatter(state: EditorState): string {
  const value: unknown = state.doc.attrs[ATTR];
  return typeof value === 'string' ? value : '';
}

/** Milkdown's own doc node with one more attribute; it must be used after the commonmark preset */
export const frontMatterDocSchema = $node('doc', (ctx) => {
  const base: NodeSchema | undefined = ctx.get(nodesCtx).find(([id]) => id === 'doc')?.[1];
  if (!base) throw new Error('front matter: the doc node must be registered first');
  return { ...base, attrs: { ...base.attrs, [ATTR]: { default: '' } } };
});

/** Set the front matter; `undoable: false` for loading a file, so Ctrl+Z never empties it */
export function setDocFrontMatter(view: EditorView, frontMatter: string, undoable: boolean) {
  if (docFrontMatter(view.state) === frontMatter) return;
  const tr = view.state.tr.setDocAttribute(ATTR, frontMatter);
  view.dispatch(undoable ? closeHistory(tr) : tr.setMeta('addToHistory', false));
}

/** Draws the properties box above the page and keeps it in step with the document */
export function frontMatterView(root: HTMLElement) {
  return $prose(() => new Plugin({
    key: new PluginKey('nvFrontMatter'),
    view: (view) => {
      let focusAfterEdit: FrontMatterFocus | undefined;
      const draw = (v: EditorView) => {
        const frontMatter = docFrontMatter(v.state);
        const old = root.querySelector<HTMLDetailsElement>(':scope > .fm-box');
        const open = old?.open ?? true;
        old?.remove();
        root.classList.toggle('has-fm', frontMatter !== '');
        if (!frontMatter) return;
        const box = frontMatterBox(frontMatter, {
          change: (changed, focus) => {
            focusAfterEdit = focus;
            setDocFrontMatter(v, changed, true);
            focusAfterEdit = undefined;
          },
          done: () => v.focus(),
          history: (again) => { (again ? redo : undo)(v.state, v.dispatch); },
        }, focusAfterEdit);
        box.open = open;
        root.prepend(box);
      };
      draw(view);
      return {
        update: (v, prev) => { if (docFrontMatter(v.state) !== docFrontMatter(prev)) draw(v); },
        destroy: () => root.querySelector(':scope > .fm-box')?.remove(),
      };
    },
  }));
}
