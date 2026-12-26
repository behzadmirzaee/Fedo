// Pasting into a table cell, and pasting a table (#182). A cell holds one paragraph: several paragraphs, a list or
// code used to spill into new columns or cut the table in two. Here they stay in the cell, with a line break between them.
import { editorViewOptionsCtx, parserCtx } from '@milkdown/kit/core';
import { Fragment, Slice } from '@milkdown/kit/prose/model';
import { Selection } from '@milkdown/kit/prose/state';
import { CellSelection } from '@milkdown/kit/prose/tables';
import type { Ctx } from '@milkdown/kit/ctx';
import type { Node as ProseNode, Schema } from '@milkdown/kit/prose/model';
import type { EditorView } from '@milkdown/kit/prose/view';
import { inOneCell } from './line-breaks.js';

const BULLET = '• ';
const TASK = { open: '☐ ', done: '☑ ' };
const numbered = (n: number): string => `${String(n)}. `;

// ---------- into a cell ----------

type Line = ProseNode[];

function markerOf(item: ProseNode, n: number, ordered: boolean): string {
  if (typeof item.attrs.checked === 'boolean') return item.attrs.checked ? TASK.done : TASK.open;
  return ordered ? numbered(n) : BULLET;
}

/** the parts of one paragraph, cut where it breaks */
function linesOfText(block: ProseNode): Line[] {
  const lines: Line[] = [[]];
  block.forEach((child) => {
    if (child.type.name === 'hardbreak') lines.push([]);
    else lines.at(-1)?.push(child);
  });
  return lines;
}

function linesOfCode(block: ProseNode, schema: Schema): Line[] {
  const { inlineCode } = schema.marks;
  return block.textContent.split('\n').map((line) => (line.trim() ? [schema.text(line, inlineCode ? [inlineCode.create()] : [])] : []));
}

function linesOf(node: ProseNode, schema: Schema): Line[] {
  if (node.type.spec.code) return linesOfCode(node, schema);
  if (node.isTextblock) return linesOfText(node);
  if (node.type.name === 'image-block') {
    const { image } = schema.nodes;
    return image ? [[image.create({ src: String(node.attrs.src), alt: String(node.attrs.alt ?? ''), title: String(node.attrs.caption ?? '') })]] : [];
  }
  const ordered = node.type.name === 'ordered_list';
  const first = ordered ? Number(node.attrs.order ?? 1) : 1;
  const lines: Line[] = [];
  node.forEach((child, _offset, i) => {
    const inside = linesOf(child, schema).filter((line) => line.length);
    if (child.type.name === 'list_item') inside[0]?.unshift(schema.text(markerOf(child, first + i, ordered)));
    lines.push(...inside);
  });
  return lines;
}

const hasTable = (content: Fragment): boolean => {
  let found = false;
  content.descendants((node) => { found ||= node.type.spec.tableRole !== undefined; return !found; });
  return found;
};

/** one paragraph without a break needs nothing from us: the editor's own way also keeps what is around the caret */
const isOneLine = (node: ProseNode): boolean => node.isInline || (node.isTextblock && !node.type.spec.code && linesOfText(node).length === 1);

/** What was copied, as the content of one paragraph. Null for text that is one line anyway. */
export function asOneParagraph(content: Fragment, schema: Schema): Fragment | null {
  const { hardbreak } = schema.nodes;
  const only = content.childCount === 1 ? content.firstChild : null;
  if (!hardbreak || !content.childCount || content.firstChild?.isInline || (only && isOneLine(only))) return null;
  const blocks: Line[] = [];
  content.forEach((node) => { blocks.push(...linesOf(node, schema)); });
  const lines = blocks.filter((line) => line.length);
  // a few words out of a list are only words
  if (only && !only.isTextblock && lines.length === 1 && isOneLine(deepest(only))) return deepest(only).content;
  return Fragment.fromArray(lines.flatMap((line, i) => (i ? [hardbreak.create(), ...line] : line)));
}
const deepest = (node: ProseNode): ProseNode => (node.isTextblock || !node.firstChild ? node : deepest(node.firstChild));

/** code copied from an editor is taken as it stands, not read as Markdown */
const plainLines = (text: string, schema: Schema): Fragment => Fragment.fromArray(text.split(/\r\n?|\n/).filter((line) => line.trim())
  .flatMap((line) => schema.nodes.paragraph?.create(null, schema.text(line)) ?? []));

const HTML_TABLE = /<t[dhr][\s>]/i;

function pasteIntoCell(ctx: Ctx, view: EditorView, event: ClipboardEvent, slice: Slice): boolean {
  const { state } = view;
  const cells = state.selection instanceof CellSelection;
  if (!view.editable || !event.clipboardData || (!cells && !inOneCell(state))) return false;
  const text = event.clipboardData.getData('text/plain');
  const html = event.clipboardData.getData('text/html');
  if (HTML_TABLE.test(html)) return false;
  const fromCodeEditor = text !== '' && event.clipboardData.getData('vscode-editor-data') !== '';
  // ProseMirror has already put copied paragraphs into cells of their own; what is in those is taken out again
  const content = fromCodeEditor ? plainLines(text, state.schema) : html ? slice.content : text ? ctx.get(parserCtx)(text).content : null;
  if (!html && content && hasTable(content)) return false;
  const inCell = content && (asOneParagraph(content, state.schema) ?? (fromCodeEditor ? content.firstChild?.content : null));
  const { paragraph } = state.schema.nodes;
  if (!inCell || !paragraph) return false;
  const tr = cells
    ? state.tr.replaceSelection(new Slice(Fragment.from(paragraph.create(null, inCell)), 0, 0))
    : state.tr.replaceWith(state.selection.from, state.selection.to, inCell);
  if (!cells) tr.setSelection(Selection.near(tr.doc.resolve(state.selection.from + inCell.size), -1));
  view.dispatch(tr.scrollIntoView().setMeta('paste', true).setMeta('uiEvent', 'paste'));
  return true;
}

// ---------- a whole table ----------

const BLOCKS = 'p, div, li, h1, h2, h3, h4, h5, h6, blockquote, pre';
const holdsBlocks = (node: Node): node is Element => node instanceof Element && (node.matches(BLOCKS) || node.querySelector(BLOCKS) !== null);
const isBlank = (line: readonly Node[]): boolean => line.every((node) => !node.textContent?.trim() && !(node instanceof Element && (node.matches('img') || node.querySelector('img'))));

function htmlMarker(item: Element): string {
  const box = item.querySelector<HTMLInputElement>(':scope > input[type=checkbox], :scope > p > input[type=checkbox]');
  if (box) return box.hasAttribute('checked') ? TASK.done : TASK.open;
  const list = item.parentElement;
  if (!(list instanceof HTMLOListElement)) return BULLET;
  return numbered(list.start + [...list.querySelectorAll(':scope > li')].indexOf(item));
}

function htmlLines(node: Node): Node[][] {
  const lines: Node[][] = [[]];
  for (const child of node.childNodes) {
    if (holdsBlocks(child)) lines.push(...htmlLines(child), []);
    else lines.at(-1)?.push(child);
  }
  const full = lines.filter((line) => !isBlank(line));
  if (node instanceof Element && node.matches('li')) full[0]?.unshift(document.createTextNode(htmlMarker(node)));
  return full;
}

/** in a copied table, the paragraphs and list items of a cell become lines of it */
export function linesInCells(html: string): string {
  if (!HTML_TABLE.test(html)) return html;
  const page = document.createElement('template');
  page.innerHTML = html;
  let changed = false;
  for (const cell of page.content.querySelectorAll('td, th')) {
    if (cell.querySelector('table') || !cell.querySelector(BLOCKS)) continue;
    const lines = htmlLines(cell);
    if (lines.length < 2 && !cell.querySelector('li')) continue;
    cell.replaceChildren(...lines.flatMap((line, i) => (i ? [document.createElement('br'), ...line] : line)));
    changed = true;
  }
  return changed ? page.innerHTML : html;
}

/** Set on the editor itself: Milkdown's own plugin would take the paste before a later one sees it. */
export function useCellPaste(ctx: Ctx): void {
  ctx.update(editorViewOptionsCtx, (prev) => ({
    ...prev,
    handlePaste: (view, event, slice) => pasteIntoCell(ctx, view, event, slice),
    transformPastedHTML: (html, view) => linesInCells(prev.transformPastedHTML?.call(undefined, html, view) ?? html),
  }));
}
