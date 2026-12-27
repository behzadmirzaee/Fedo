// The editor's side of simple-tags.ts: one mark for `<kbd>`, `<sup>`, `<mark>`, `<u>`, `<b>` and `<i>`.
import { $markSchema, $remark } from '@milkdown/kit/utils';
import { SIMPLE_TAGS, isSimpleTagName, readSimpleTags } from './simple-tags.js';
import type { Editor } from '@milkdown/kit/core';
import type { Root } from 'mdast';
import type { SimpleTagName } from './simple-tags.js';

const simpleTagsRemark = $remark('nvSimpleTags', () => () => (tree: Root) => { readSimpleTags(tree); });

/** the mark's attributes, which ProseMirror leaves untyped */
const attrsOf = ({ tag, turn }: Record<string, unknown>): { tag: SimpleTagName; turn: 0 | 1 } => ({ tag: isSimpleTagName(tag) ? tag : 'b', turn: turn === 1 ? 1 : 0 });

/** Only Fedo's own elements are read from pasted HTML: `<b>` of a web page is bold text, `**` in the file. */
const TAG_ATTRIBUTE = 'data-nv-tag';
const BEFORE_BOLD_AND_ITALIC = 60;

const simpleTagSchema = $markSchema('simpleTag', () => ({
  attrs: { tag: {}, turn: { default: 0 } },
  inclusive: false,
  parseDOM: SIMPLE_TAGS.map((tag) => ({
    tag: `${tag}[${TAG_ATTRIBUTE}]`,
    priority: BEFORE_BOLD_AND_ITALIC,
    getAttrs: (dom) => ({ tag, turn: dom.getAttribute(TAG_ATTRIBUTE) === '1' ? 1 : 0 }),
  })),
  toDOM: (mark) => {
    const { tag, turn } = attrsOf(mark.attrs);
    return [tag, { [TAG_ATTRIBUTE]: String(turn) }, 0];
  },
  parseMarkdown: {
    match: (node) => node.type === 'simpleTag',
    runner: (state, node, markType) => {
      state.openMark(markType, attrsOf(node));
      state.next(node.children);
      state.closeMark(markType);
    },
  },
  toMarkdown: {
    match: (mark) => mark.type.name === 'simpleTag',
    runner: (state, mark) => { state.withMark(mark, 'simpleTag', undefined, attrsOf(mark.attrs)); },
  },
}));

/** after line-breaks.ts, which turns `<br>` between the words of a tag into a break */
export function useSimpleTags(editor: Editor): void {
  editor.use(simpleTagsRemark).use(simpleTagSchema);
}
