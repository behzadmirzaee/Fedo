// The editor's side of tildes.ts: the subscript mark, struck text that remembers its `~`, and what typing them does.
import { strikethroughInputRule, strikethroughSchema } from '@milkdown/kit/preset/gfm';
import { markRule } from '@milkdown/kit/prose';
import { $inputRule, $markSchema, $remark } from '@milkdown/kit/utils';
import { subscriptFromMarkdown, subscriptSyntax } from './subscript-syntax.js';
import { readTildes } from './tildes.js';
import type { Editor } from '@milkdown/kit/core';
import type { Root } from 'mdast';

const tildesRemark = $remark('nvTildes', () => function nvTildes() {
  const data = this.data();
  (data.micromarkExtensions ??= []).push(subscriptSyntax);
  (data.fromMarkdownExtensions ??= []).push(subscriptFromMarkdown);
  return (tree: Root, file) => { readTildes(tree, String(file)); };
});

const subscriptSchema = $markSchema('subscript', () => ({
  attrs: { html: { default: false } },
  inclusive: false,
  parseDOM: [{ tag: 'sub' }, { style: 'vertical-align=sub' }],
  toDOM: () => ['sub', 0],
  parseMarkdown: {
    match: (node) => node.type === 'subscript',
    runner: (state, node, markType) => {
      state.openMark(markType, { html: node.html === true });
      state.next(node.children);
      state.closeMark(markType);
    },
  },
  toMarkdown: {
    match: (mark) => mark.type.name === 'subscript',
    runner: (state, mark) => { state.withMark(mark, 'subscript', undefined, { html: mark.attrs.html === true }); },
  },
}));

const struckSchema = strikethroughSchema.extendSchema((prev) => (ctx) => {
  const base = prev(ctx);
  return {
    ...base,
    attrs: { ...base.attrs, marker: { default: null } },
    parseMarkdown: {
      match: base.parseMarkdown.match,
      runner: (state, node, markType) => {
        state.openMark(markType, { marker: node.marker === '~' ? '~' : null });
        state.next(node.children);
        state.closeMark(markType);
      },
    },
    toMarkdown: {
      match: base.toMarkdown.match,
      runner: (state, mark) => { state.withMark(mark, 'delete', undefined, { marker: mark.attrs.marker === '~' ? '~' : null }); },
    },
  };
});

/** only with two: the second `~` of «~5 g of CO~2~» opens a subscript, and that of «from ~5 to ~10» nothing */
const struckRule = $inputRule((ctx) => markRule(/(?<![\w:/~])~~(?![\s~])((?:(?!~~).)*?[^\s~])~~$/, strikethroughSchema.type(ctx)));
/** `H~2~`, but not in an address, a path or code */
const subscriptRule = $inputRule((ctx) => markRule(/(?<=^[^`]*(?:`[^`]*`[^`]*)*)(?<!~|(?:\/\/|www\.|[\\/])\S*)~(?=[\p{L}\p{N}])([^\s~`\\/]*[\p{L}\p{N}])~$/u, subscriptSchema.type(ctx)));

/** takes the place of Milkdown's own rule, which strikes «5 to» out as soon as the second `~` of «from ~5 to ~10» is typed */
export async function useTildes(editor: Editor): Promise<void> {
  await editor.remove(strikethroughInputRule);
  editor.use(tildesRemark).use(subscriptSchema).use(struckSchema).use(struckRule).use(subscriptRule);
}
