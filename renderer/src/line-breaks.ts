// The editor's side of line-tags.ts: `<br>` is a line break on the page, and Shift+Enter makes one in a table cell too.
import { hardbreakSchema, headingSchema, remarkPreserveEmptyLinePlugin } from '@milkdown/kit/preset/commonmark';
import { NodeSelection, Plugin, PluginKey, TextSelection } from '@milkdown/kit/prose/state';
import { $prose, $remark } from '@milkdown/kit/utils';
import type { Editor } from '@milkdown/kit/core';
import type { Node as ProseNode, ResolvedPos } from '@milkdown/kit/prose/model';
import type { Command, EditorState, Selection } from '@milkdown/kit/prose/state';
import type { EditorView } from '@milkdown/kit/prose/view';
import type { NodeSchema } from '@milkdown/kit/transformer';
import type { Root } from 'mdast';
import { readLineTags } from './line-tags.js';
import { IS_MAC } from './mac-keys.js';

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

const endsLine = (node: ProseNode | null): boolean => node?.type.name === 'hardbreak' && !node.attrs.isInline;

/** the caret, or the end of the selection that Shift moves, stands right at a break, and there is a line on its other side */
function movesOverBreak({ selection }: EditorState, { key, shiftKey }: KeyboardEvent): boolean {
  if (!(selection instanceof TextSelection) || (!selection.empty && !shiftKey)) return false;
  const { nodeBefore, nodeAfter } = selection.$head;
  return (key === 'ArrowDown' && endsLine(nodeAfter)) || (key === 'ArrowUp' && endsLine(nodeBefore));
}

/** the first click in a cell selects its text as one piece (patches/@milkdown+components) */
const isCellText = (selection: Selection): boolean => selection instanceof NodeSelection && selection.node.isTextblock && /^table_(?:cell|header)$/.test(selection.$from.parent.type.name);

/**
 * ⌘← and ⌘→ go to an end of the line, which the browser does right. ProseMirror takes them for plain arrows: at a break it
 * steps into another line, at the end of the text above a picture it selects the picture, and from a clicked cell it goes to the next one.
 */
const goesToLineEnd = ({ selection }: EditorState, { key, metaKey, ctrlKey, altKey }: KeyboardEvent): boolean =>
  IS_MAC && metaKey && !ctrlKey && !altKey && (key === 'ArrowLeft' || key === 'ArrowRight') && (selection instanceof TextSelection || isCellText(selection));

/** Shift moves the end of a selection to another line of the same cell; prosemirror-tables looks at the other end and takes whole cells */
function selectsInCell(view: EditorView, { key, shiftKey }: KeyboardEvent): boolean {
  const { selection } = view.state;
  if (!shiftKey || !(selection instanceof TextSelection) || !isInCell(selection.$head)) return false;
  const block = view.nodeDOM(selection.$head.before());
  if (!(block instanceof Element)) return false;
  const box = block.getBoundingClientRect();
  const caret = view.coordsAtPos(selection.head);
  const height = caret.bottom - caret.top;
  return key === 'ArrowUp' ? caret.top - box.top > height : key === 'ArrowDown' && box.bottom - caret.bottom > height;
}

const lineKeys = $prose(() => new Plugin({
  key: new PluginKey('nv-line-keys'),
  props: {
    handleDOMEvents: {
      keydown: (view, e) => {
        // The browser alone moves the caret right here. ProseMirror first steps over the invisible element it keeps on an
        // empty line, which skips a line on the way down and stays put on the way up; in a table it goes to the next cell (#184).
        if (goesToLineEnd(view.state, e)) return true;
        const plain = !e.ctrlKey && !e.altKey && !e.metaKey && !e.isComposing;
        if (plain && (movesOverBreak(view.state, e) || selectsInCell(view, e))) return true;
        // Milkdown refuses a break in a table, and its own command would put a new paragraph there
        if (!plain || !e.shiftKey || e.key !== 'Enter') return false;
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
  editor.use(lineTagsRemark).use(remarkPreserveEmptyLinePlugin).use(taggedBreak).use(headingWithTags).use(lineKeys);
}
