// `~` in Markdown: `~~struck~~`, `H~2~O` (a subscript, as Typora and Pandoc read it) and a plain «about» (`~5 MB`).
// GitHub and Obsidian write a subscript as `H<sub>2</sub>O`: it is read too, and stays as it is in the file.
import { visitParents } from './link-definitions.js';
import type { Delete, Node, Parent, PhrasingContent, Root, RootContent, Text } from 'mdast';

/** `~2~`: only text, without a space; or `<sub>any text</sub>` */
export interface Subscript extends Parent {
  type: 'subscript';
  html?: boolean;
  children: PhrasingContent[];
}
/** struck text; `~` when the file has one on each side, which GitHub reads as struck too */
export type Struck = Delete & { marker?: string | null };

declare module 'mdast' {
  interface PhrasingContentMap { subscript: Subscript }
  interface RootContentMap { subscript: Subscript }
}

const isText = (node: Node): node is Text => node.type === 'text';
const hasChildren = (node: Node): node is Parent => 'children' in node;
const leavesOf = (node: Node): Node[] => (hasChildren(node) ? node.children.flatMap(leavesOf) : [node]);
const readsAsSubscript = (node: Parent): boolean => leavesOf(node).every((leaf) => isText(leaf) && !/\s/.test(leaf.value));

/** a letter subscript-syntax.ts takes in `~…~`; others could be a mark of their own, which Markdown's own way of reading `~` deals with */
export const isPlainLetter = (character: string): boolean => /[^\s~`\\*_[\]<>&$]/.test(character);
const isPlain = (text: string): boolean => Array.from(text).every(isPlainLetter);

/** how many `~` stand on each side of struck text; one would make a subscript of a single word */
export const struckSize = (node: Struck): 1 | 2 => (node.marker === '~' && !readsAsSubscript(node) ? 1 : 2);

// ---------- from the file ----------

/** struck text in struck text is one struck text: the page has no second line for it */
const unstruck = (children: readonly RootContent[]): RootContent[] => children.flatMap((child) => {
  if (!hasChildren(child)) return [child];
  const inside = unstruck(child.children);
  return child.type === 'delete' ? inside : [Object.assign({ ...child }, { children: inside })];
});

const isTag = (node: RootContent | undefined, value: string): boolean => node?.type === 'html' && node.value === value;

/** `<sub>`, its text and `</sub>` are three nodes in Markdown; with anything but plain text between them they stay HTML */
function joinSubTags(children: readonly RootContent[]): RootContent[] {
  const out: RootContent[] = [];
  for (let i = 0; i < children.length; i++) {
    const [child, inside, end] = children.slice(i, i + 3);
    if (!child) break;
    if (isTag(child, '<sub>') && inside?.type === 'text' && /^\S(?:.*\S)?$/.test(inside.value) && isTag(end, '</sub>')) {
      out.push({ type: 'subscript', html: true, children: [inside] });
      i += 2;
    } else out.push(child);
  }
  return out;
}

/** Markdown has one kind of node for `~a~` and `~~a~~`; `source` tells which it was */
function tildeMark(node: Delete, source: string): RootContent {
  const start = node.position?.start.offset;
  const struck = Object.assign({ ...node }, { children: unstruck(node.children) });
  if (start === undefined || source[start + 1] === '~') return struck;
  return readsAsSubscript(node) ? { type: 'subscript', children: node.children } : Object.assign<Delete, Partial<Struck>>(struck, { marker: '~' });
}

/** what is inside a mark comes first: `~2~` in `~~H~2~O~~` is a subscript before the rest is struck */
export function readTildes(node: Parent, source: string): void {
  node.children = joinSubTags(node.children).map((child) => {
    if (hasChildren(child)) readTildes(child, source);
    return child.type === 'delete' ? tildeMark(child, source) : child;
  });
}

// ---------- to the file ----------

const loweredWord = (value: string): Subscript | Text => (/\s/.test(value) ? { type: 'text', value } : { type: 'subscript', children: [{ type: 'text', value }] });

/** the words of a subscript, each lowered by itself, whatever they stand in */
function lowerWords(node: RootContent): RootContent[] {
  if (isText(node)) return node.value.split(/(\s+)/).filter(Boolean).map(loweredWord);
  if (!hasChildren(node)) return [node];
  const children = node.children.flatMap(lowerWords);
  return node.type === 'subscript' ? children : [Object.assign({ ...node }, { children })];
}

const inTags = (node: Subscript): RootContent[] => [{ type: 'html', value: '<sub>' }, ...node.children, { type: 'html', value: '</sub>' }];

/** struck texts side by side are one, or their `~` would run together */
function joinStruck(children: readonly RootContent[]): RootContent[] {
  const out: RootContent[] = [];
  for (const child of children) {
    const last = out.at(-1);
    if (child.type === 'delete' && last?.type === 'delete') out[out.length - 1] = { type: 'delete', children: [...last.children, ...child.children] };
    else out.push(child);
  }
  return out;
}

/**
 * Subscripts go around single words, inside bold and links: only there does Markdown read them back.
 * Next to the `~~` of struck text their `~` would make a run of three, so there they are written as `<sub>`.
 */
export function settleTildes(tree: Root): void {
  visitParents(tree, (parent) => {
    if (parent.type === 'subscript' || !parent.children.some((child) => child.type === 'subscript' || child.type === 'delete')) return;
    const children = joinStruck(parent.children).flatMap((child) => (child.type === 'subscript' && !child.html ? lowerWords(child) : [child]));
    const besideTilde = (at: number): boolean => {
      const next = children[at];
      return next ? next.type === 'delete' || next.type === 'subscript' : parent.type === 'delete';
    };
    // `x~i_1~y~2~`: read from the left, `~y~` would be the subscript
    const hidesNext = (node: Subscript, at: number): boolean => {
      const next = children[at + 1];
      return children[at + 2]?.type === 'subscript' && next?.type === 'text' && isPlain(next.value) && !node.children.every((inside) => isText(inside) && isPlain(inside.value));
    };
    parent.children = children.flatMap((child, i) => (child.type === 'subscript' && (child.html || besideTilde(i - 1) || besideTilde(i + 1) || hidesNext(child, i)) ? inTags(child) : [child]));
  });
}

const isSpace = (character: string): boolean => !character || /\s/.test(character);
const isPunctuation = (character: string): boolean => /[\p{P}\p{S}]/u.test(character);

/** whether a run of `~` between these two can open a mark; with the two the other way round: close one */
export const canOpen = (before: string, after: string): boolean => !isSpace(after) && (!isPunctuation(after) || isSpace(before) || isPunctuation(before));

/** stands for a `~` that is part of a mark, among those that are text */
const MARK_TILDE = '\uE000';
const marked = (node: Parent, size: number): string => MARK_TILDE.repeat(size) + flat(node.children) + MARK_TILDE.repeat(size);

/** a paragraph as one line, where everything but text is a punctuation mark at its edges, as in the file */
function flat(children: readonly RootContent[]): string {
  return children.map((child) => {
    if (child.type === 'text') return child.value.replaceAll(MARK_TILDE, ' ');
    if (child.type === 'subscript') return marked(child, 1);
    if (child.type === 'delete') return marked(child, struckSize(child));
    if (child.type === 'break') return '\n';
    return hasChildren(child) ? `*${flat(child.children)}*` : '*';
  }).join('');
}

interface Run { tildes: string; start: number; end: number; opens: boolean; closes: boolean; paired: boolean }

function runsIn(line: string): Run[] {
  return [...line.matchAll(/[~\uE000]+/g)].map(({ 0: tildes, index: start }) => {
    const end = start + tildes.length;
    const before = Array.from(line.slice(Math.max(0, start - 2), start)).at(-1) ?? '';
    const after = Array.from(line.slice(end, end + 2))[0] ?? '';
    return { tildes, start, end, opens: canOpen(before, after), closes: canOpen(after, before), paired: false };
  });
}

/** first subscripts, as subscript-syntax.ts finds them; then each run that can close takes the nearest one before it that can open and is as long */
function pairRuns(runs: readonly Run[], line: string): void {
  runs.forEach((opener, i) => {
    const closer = runs[i + 1];
    if (!closer || opener.paired || !opener.opens || !closer.closes || opener.tildes.length + closer.tildes.length > 2) return;
    if (isPlain(line.slice(opener.end, closer.start))) opener.paired = closer.paired = true;
  });
  runs.forEach((closer, i) => {
    if (closer.paired || !closer.closes) return;
    const opener = runs.slice(0, i).findLast((run) => run.opens && !run.paired && run.tildes.length === closer.tildes.length);
    if (opener) opener.paired = closer.paired = true;
  });
}

/** Whether each `~` in the text of a paragraph is plain text also without a `\` before it: Markdown finds nothing to pair it with. */
export function tildesAreHarmless(children: readonly RootContent[]): boolean {
  const line = flat(children);
  const runs = runsIn(line);
  pairRuns(runs, line);
  return runs.every(({ tildes, paired }) => !tildes.includes('~') || (!paired && /^~~?$/.test(tildes)));
}
