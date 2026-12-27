// Line breaks written as `<br>`. A row of a table and a heading written with `###` are one line in the file,
// so there every break on the page has to be a tag: a real one ends the row and the table falls apart (#182).
import { visitParents } from './link-definitions.js';
import type { Parent, PhrasingContent, Root, RootContent } from 'mdast';

declare module 'mdast' {
  /** the break as the file has it: `<br>`, `<br/>`, `<BR>`… */
  interface BreakData { tag?: string }
}

export const LINE_TAG = '<br>';
const IS_LINE_TAG = /^<br\s*\/?>$/i;
/** a line break in a paragraph, also one that is still a tag */
export const isLineBreak = (node: RootContent): boolean => node.type === 'break' || (node.type === 'html' && IS_LINE_TAG.test(node.value));
const LINE_END = /[ \t]*(?:\r\n?|\n)[ \t]*/;
/** inline code, which never goes on after an empty line */
const CODE = /(?<![`\\])(`+)(?!`)(?:[^\n]|\n(?!\s*\n))*?(?<!`)\1(?!`)/g;

/** changes Markdown text, but not the inline code in it */
export function outsideCode(markdown: string, change: (text: string) => string): string {
  let out = '', from = 0;
  for (const code of markdown.matchAll(CODE)) {
    out += change(markdown.slice(from, code.index)) + code[0];
    from = code.index + code[0].length;
  }
  return out + change(markdown.slice(from));
}

/** puts something else in place of the tags in Markdown text; an escaped tag and one in code are text */
export const replaceLineTags = (markdown: string, by: string): string =>
  outsideCode(markdown, (text) => text.replace(/[ \t]*(?<!\\)<br\s*\/?>[ \t]*/gi, by));

// ---------- from the file ----------

/** blocks that hold blocks: a tag there is Milkdown's own sign for an empty line */
const HOLDS_BLOCKS = new Set(['root', 'blockquote', 'listItem', 'footnoteDefinition']);
const isEmptyLine = ({ type, children }: Parent): boolean => HOLDS_BLOCKS.has(type) || (type === 'paragraph' && children.length === 1);

/** `<br>` in a line of text becomes a break that remembers how it was written */
export function readLineTags(tree: Root): void {
  visitParents(tree, (parent) => {
    if (isEmptyLine(parent)) return;
    parent.children = parent.children.map((child) =>
      (child.type === 'html' && IS_LINE_TAG.test(child.value) ? { type: 'break', data: { tag: child.value } } : child));
  });
}

// ---------- to the file ----------

const isOneLine = (node: Parent): boolean => node.type === 'tableCell' || (node.type === 'heading' && 'depth' in node && Number(node.depth) > 2);
const lineTag = (): PhrasingContent => ({ type: 'html', value: LINE_TAG });

function inOneLine(node: RootContent): RootContent[] {
  if (node.type === 'break') return [lineTag()];
  if (node.type === 'html') return [{ ...node, value: node.value.split(LINE_END).join(' ') }];
  if (node.type === 'text') {
    return node.value.split(LINE_END).flatMap((value, i): RootContent[] => [...(i ? [lineTag()] : []), ...(value ? [{ ...node, value }] : [])]);
  }
  return 'children' in node ? [Object.assign({ ...node }, { children: node.children.flatMap(inOneLine) })] : [node];
}

/** every break in a cell or a small heading becomes a tag */
export function writeLineTags(tree: Root): void {
  visitParents(tree, (parent) => {
    if (isOneLine(parent)) parent.children = parent.children.flatMap(inOneLine);
  });
}
