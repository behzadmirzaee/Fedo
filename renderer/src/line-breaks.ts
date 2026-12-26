// The editor's side of line-tags.ts: `<br>` is a line break on the page, and Shift+Enter makes one in a table cell too.
import { hardbreakSchema, headingSchema, remarkPreserveEmptyLinePlugin } from '@milkdown/kit/preset/commonmark';
import { Plugin, PluginKey, TextSelection } from '@milkdown/kit/prose/state';
import { $prose, $remark } from '@milkdown/kit/utils';
import type { Editor } from '@milkdown/kit/core';
import type { Node as ProseNode, ResolvedPos } from '@milkdown/kit/prose/model';
import type { Command, EditorState } from '@milkdown/kit/prose/state';
import type { NodeSchema } from '@milkdown/kit/transformer';
import type { Root } from 'mdast';
import { readLineTags } from './line-tags.js';

const lineTagsRemark = $remark('nvLineTags', () => () => (tree: Root) => { readLineTags(tree); });

const tagOf = (node: ProseNode): string => String(node.attrs.tag ?? '');

const taggedBreak = hardbreakSchema.extendSchema((prev) => (ctx) => {
  const base = prev(ctx);
  return {
    ...base,
    attrs: { ...base.attrs, tag: { default: null } },
    parseMarkdown: {
      match: base.parseMarkdown.match,
      runner: (state, node, type) => {
        const data: { isInline?: boolean; tag?: string } | undefined = node.data;
        state.addNode(type, { isInline: data?.isInline === true, tag: data?.tag ?? null });
      },
    },
    toMarkdown: {
      match: base.toMarkdown.match,
      runner: (state, node) => {
        if (tagOf(node)) state.addNode('html', undefined, tagOf(node));
        else base.toMarkdown.runner(state, node);
      },
    },
  };
});

type ToMarkdown = NodeSchema['toMarkdown'];
/** Milkdown leaves out a break at the end of a block; one that the file has as a tag stays */
export const keepLastTag = (base: ToMarkdown, type: string, propsOf: (node: ProseNode) => Record<string, number> = () => ({})): ToMarkdown => ({
  match: base.match,
  runner: (state, node) => {
    const last = node.lastChild;
    if (last?.type.name === 'hardbreak' && tagOf(last)) state.openNode(type, undefined, propsOf(node)).next(node.content).closeNode();
    else base.runner(state, node);
  },
});

/** a cell keeps the break at its end too, so the page is the same after opening the file again */
export const keepCellBreaks = (base: ToMarkdown): ToMarkdown => ({
  match: base.match,
  runner: (state, node) => {
    const line = node.firstChild;
    if (node.childCount === 1 && line?.lastChild?.type.name === 'hardbreak') state.openNode('tableCell').next(line.content).closeNode();
    else base.runner(state, node);
  },
});

const headingWithTags = headingSchema.extendSchema((prev) => (ctx) => {
  const base = prev(ctx);
  return { ...base, toMarkdown: keepLastTag(base.toMarkdown, 'heading', (node) => ({ depth: Number(node.attrs.level) })) };
});

export const isInCell = ($pos: ResolvedPos): boolean => $pos.depth > 1 && /^table_(?:cell|header)$/.test($pos.node(-1).type.name);

/** the caret or the selected text is inside one table cell */
export const inOneCell = ({ selection }: EditorState): boolean =>
  selection instanceof TextSelection && selection.$from.sameParent(selection.$to) && isInCell(selection.$from);

const breakInCell: Command = (state, dispatch) => {
  const { hardbreak } = state.schema.nodes;
  if (!hardbreak || !inOneCell(state)) return false;
  dispatch?.(state.tr.replaceSelectionWith(hardbreak.create(), false).scrollIntoView());
  return true;
};

/** the caret is on an empty line of a cell that has another line that way */
function leavesEmptyLine({ selection }: EditorState, key: string): boolean {
  if (!(selection instanceof TextSelection) || !selection.empty || !isInCell(selection.$from)) return false;
  const { nodeBefore, nodeAfter } = selection.$from;
  const above = nodeBefore?.type.name === 'hardbreak';
  const below = nodeAfter?.type.name === 'hardbreak';
  return key === 'ArrowDown' ? below && (above || !nodeBefore) : key === 'ArrowUp' && above && (below || !nodeAfter);
}

// Milkdown refuses a break in a table, and its own command would put a new paragraph there
const cellBreakKey = $prose(() => new Plugin({
  key: new PluginKey('nv-cell-break'),
  props: {
    handleDOMEvents: {
      keydown: (view, e) => {
        // an empty line has no size to measure, so prosemirror-tables would go to the next cell: the browser moves the caret
        if (!e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey && leavesEmptyLine(view.state, e.key)) return true;
        if (e.key !== 'Enter' || !e.shiftKey || e.ctrlKey || e.altKey || e.metaKey || e.isComposing) return false;
        if (!view.editable || !breakInCell(view.state, view.dispatch)) return false;
        e.preventDefault();
        return true;
      },
    },
  },
}));

export async function useLineBreaks(editor: Editor): Promise<void> {
  // it empties a cell that has nothing but a `<br>`, so it reads the page after us
  await editor.remove(remarkPreserveEmptyLinePlugin);
  editor.use(lineTagsRemark).use(remarkPreserveEmptyLinePlugin).use(taggedBreak).use(headingWithTags).use(cellBreakKey);
}
