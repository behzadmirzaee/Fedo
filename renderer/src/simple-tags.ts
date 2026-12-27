// Simple HTML tags in a line of text, as READMEs on GitHub use them: `<kbd>Ctrl</kbd>`, `x<sup>2</sup>`, `<mark>…</mark>`.
// They are shown for what they mean and stay in the file as they are written: `<b>` never becomes `**` (#183).
import { isLineBreak, outsideCode } from './line-tags.js';
import { visitParents } from './link-definitions.js';
import type { Parent, PhrasingContent, Root, RootContent } from 'mdast';

export const SIMPLE_TAGS = ['kbd', 'sup', 'mark', 'u', 'b', 'i'] as const;
export type SimpleTagName = (typeof SIMPLE_TAGS)[number];

export interface SimpleTag extends Parent {
  type: 'simpleTag';
  tag: SimpleTagName;
  /** 0 and 1 by turns when equal tags touch or have only a line break between them: `<kbd>Ctrl</kbd><kbd>S</kbd>` are two keys, not one */
  turn: 0 | 1;
  children: PhrasingContent[];
}

declare module 'mdast' {
  interface PhrasingContentMap { simpleTag: SimpleTag }
  interface RootContentMap { simpleTag: SimpleTag }
}

export const isSimpleTagName = (name: unknown): name is SimpleTagName => SIMPLE_TAGS.some((tag) => tag === name);

const OPENS = /^<(kbd|sup|sub|mark|u|b|i)>$/;
const PAIR = /(?<!\\)<(kbd|sup|sub|mark|u|b|i)>(?=\S)([^<]*[^<\s])<\/\1>/g;

/** Markdown text with only the words of its simple tags; an escaped tag and one in code are text */
export const withoutSimpleTags = (markdown: string): string => outsideCode(markdown, (text) => text.replace(PAIR, '$2'));

// ---------- from the file ----------

const openedBy = (node: RootContent | undefined): string | undefined => (node?.type === 'html' ? OPENS.exec(node.value)?.[1] : undefined);
const isWords = (node: RootContent): node is PhrasingContent => node.type === 'text' || isLineBreak(node);

/** words that neither start nor end with a space, on one line or more */
function wordsOnly(nodes: readonly RootContent[]): PhrasingContent[] | null {
  const words = nodes.filter(isWords);
  const [first] = words;
  const last = words.at(-1);
  if (words.length !== nodes.length || first?.type !== 'text' || last?.type !== 'text') return null;
  return /^\s|^$/.test(first.value) || /\s$|^$/.test(last.value) ? null : words;
}

function turnAfter(before: readonly RootContent[], tag: SimpleTagName): 0 | 1 {
  const neighbour = before.findLast((node) => !isLineBreak(node));
  return neighbour?.type === 'simpleTag' && neighbour.tag === tag && neighbour.turn === 0 ? 1 : 0;
}

/** `<kbd>`, its words and `</kbd>` are separate nodes in Markdown; with anything but words between them all of it stays HTML */
function joinTags(children: readonly RootContent[]): RootContent[] {
  const out: RootContent[] = [];
  for (let i = 0; i < children.length; i++) {
    const child = children[i];
    if (!child) break;
    const tag = openedBy(child);
    const end = tag ? children.findIndex((other, at) => at > i && other.type === 'html' && other.value === `</${tag}>`) : -1;
    if (end < 0) { out.push(child); continue; }
    const words = wordsOnly(children.slice(i + 1, end));
    if (words && isSimpleTagName(tag)) out.push({ type: 'simpleTag', tag, turn: turnAfter(out, tag), children: words });
    else out.push(...children.slice(i, end + 1));
    i = end;
  }
  return out;
}

export function readSimpleTags(tree: Root): void {
  visitParents(tree, (parent) => { parent.children = joinTags(parent.children); });
}

// ---------- to the file ----------

const text = (value: string): RootContent[] => (value ? [{ type: 'text', value }] : []);

/** the tag around words alone, with the spaces at their edges outside it: only so is it read back */
function aroundWords(node: SimpleTag, words: readonly PhrasingContent[]): RootContent[] {
  const inside = [...words];
  const outside: { before: RootContent[]; after: RootContent[] } = { before: [], after: [] };
  for (let first = inside[0]; first && (first.type !== 'text' || !first.value.trim()); first = inside[0]) outside.before.push(...inside.splice(0, 1));
  for (let last = inside.at(-1); last && (last.type !== 'text' || !last.value.trim()); last = inside.at(-1)) outside.after.unshift(...inside.splice(-1));
  const first = inside[0];
  if (first?.type !== 'text') return [...outside.before, ...outside.after];
  const lead = first.value.slice(0, first.value.length - first.value.trimStart().length);
  inside[0] = { ...first, value: first.value.trimStart() };
  const last = inside.at(-1);
  const tail = last?.type === 'text' ? last.value.slice(last.value.trimEnd().length) : '';
  if (last?.type === 'text') inside[inside.length - 1] = { ...last, value: last.value.trimEnd() };
  return [...outside.before, ...text(lead), { ...node, children: inside }, ...text(tail), ...outside.after];
}

/** `<kbd>a**b**</kbd>` would come back as HTML: the tag goes around the words of each part, inside bold, links and colours */
function aroundParts(node: SimpleTag, children: readonly RootContent[]): RootContent[] {
  const out: RootContent[] = [];
  let words: PhrasingContent[] = [];
  const flush = (): void => {
    out.push(...aroundWords(node, words));
    words = [];
  };
  for (const child of children) {
    if (isWords(child)) { words.push(child); continue; }
    flush();
    out.push('children' in child ? Object.assign({ ...child }, { children: aroundParts(node, child.children) }) : child);
  }
  flush();
  return out;
}

/** the page cuts a tag at a line break in it; its parts have the same turn, which two tags of the file never have */
function joinAcrossBreaks(children: readonly RootContent[]): RootContent[] {
  const out: RootContent[] = [];
  for (const child of children) {
    const at = out.findLastIndex((node) => !isLineBreak(node));
    const last = out[at];
    if (child.type === 'simpleTag' && last?.type === 'simpleTag' && last.tag === child.tag && last.turn === child.turn) {
      const breaks = out.splice(at + 1).filter(isWords);
      out[at] = { ...last, children: [...last.children, ...breaks, ...child.children] };
    } else out.push(child);
  }
  return out;
}

export function settleSimpleTags(tree: Root): void {
  visitParents(tree, (parent) => {
    if (parent.type === 'simpleTag' || !parent.children.some((child) => child.type === 'simpleTag')) return;
    parent.children = joinAcrossBreaks(parent.children).flatMap((child) => (child.type === 'simpleTag' ? aroundParts(child, child.children) : [child]));
  });
}
