// How the page is written back to Markdown, where Milkdown's own way loses text or formatting.
import { defaultHandlers } from 'mdast-util-to-markdown';
import type { Handle, Info, Join, Options, State } from 'mdast-util-to-markdown';
import type { Emphasis, PhrasingContent, Root, RootContent, Strong, Text } from 'mdast';
import { definitionLabel, labelsOf, visitParents } from './link-definitions.js';
import { writeLineTags } from './line-tags.js';
import { settleSimpleTags } from './simple-tags.js';
import { settleTildes, struckSize, tildesAreHarmless } from './tildes.js';
import type { DefinitionLine } from './link-definitions.js';
import type { SimpleTag } from './simple-tags.js';
import type { Struck } from './tildes.js';

type Mark = Strong | Emphasis;
type Marked = Mark & { marker?: string };

const PUNCTUATION = String.raw`[\p{P}\p{S}]`;
const STARTS_WITH_LETTER = new RegExp(`^(?!${PUNCTUATION})\\S`, 'u');
const ENDS_WITH_LETTER = new RegExp(`(?!${PUNCTUATION})\\S$`, 'u');
const LEADING = new RegExp(`^${PUNCTUATION}+`, 'u');
const TRAILING = new RegExp(`${PUNCTUATION}+$`, 'u');

const isMark = (node: PhrasingContent | undefined): node is Mark => node?.type === 'strong' || node?.type === 'emphasis';

/** the first or last text of bold or italic, also through bold and italic nested in it */
function edgeText(mark: Mark, side: 'start' | 'end'): Text | null {
  const edge = side === 'start' ? mark.children[0] : mark.children.at(-1);
  if (isMark(edge)) return edgeText(edge, side);
  return edge?.type === 'text' ? edge : null;
}

/** a coloured word or a link that is all bold: `**<span>…</span>**x` never closes, `<span>**…**</span>x` does */
function markInside(mark: Mark): PhrasingContent {
  const [only] = mark.children;
  if (mark.children.length !== 1 || (only?.type !== 'textColor' && only?.type !== 'link')) return mark;
  return { ...only, children: [{ ...mark, children: only.children }] };
}

/**
 * Markdown does not close (or open) bold and italic between punctuation and a letter: «**عنوان:**متن» comes back
 * with its stars showing. There the punctuation at the edge moves out of the mark: «**عنوان**:متن».
 */
export function movePunctuationOut(children: readonly PhrasingContent[]): PhrasingContent[] {
  const out: PhrasingContent[] = [];
  children.forEach((child, i) => {
    if (!isMark(child)) { out.push(child); return; }
    const before = children[i - 1];
    const after = children[i + 1];
    const letterBefore = before?.type === 'text' && ENDS_WITH_LETTER.test(before.value);
    const letterAfter = after?.type === 'text' && STARTS_WITH_LETTER.test(after.value);
    if (!letterBefore && !letterAfter) { out.push(child); return; }
    const mark = structuredClone(child);
    const lead = letterBefore ? takeEdge(mark, 'start', LEADING) : '';
    const tail = letterAfter ? takeEdge(mark, 'end', TRAILING) : '';
    if (lead) out.push({ type: 'text', value: lead });
    out.push(markInside(mark));
    if (tail) out.push({ type: 'text', value: tail });
  });
  return joinTexts(out);
}

/** takes the punctuation off one edge of a mark, unless nothing would be left in it */
function takeEdge(mark: Mark, side: 'start' | 'end', punctuation: RegExp): string {
  const text = edgeText(mark, side);
  const found = text && punctuation.exec(text.value)?.[0];
  if (!text || !found || found.length === text.value.length) return '';
  text.value = side === 'start' ? text.value.slice(found.length) : text.value.slice(0, -found.length);
  return found;
}

function joinTexts(children: readonly PhrasingContent[]): PhrasingContent[] {
  const out: PhrasingContent[] = [];
  for (const child of children) {
    const last = out.at(-1);
    if (child.type === 'text' && last?.type === 'text') out[out.length - 1] = { ...last, value: last.value + child.value };
    else out.push(child);
  }
  return out;
}

const hasMarks = (children: readonly RootContent[]): children is PhrasingContent[] => children.some((child) => child.type === 'strong' || child.type === 'emphasis');

// ---------- text ----------

/** labels of the link definitions the file keeps: `[label]` in the text would become a link to them */
const keptLabels = new WeakMap<State, ReadonlySet<string>>();

const ALERT = /(?<!\\)\\\[!([A-Za-z]+)\](?![:([])/g;
const WIKI_LINK = /(?<!\\)\\\[\\\[([^\n[\]]+)\]\](?![:([])/g;
/** `#tag`, where Markdown wants a space for a heading */
const TAG = /(?<!\\)\\#(?=[^\s#])/g;
/** `==marked==`, where only a line of nothing but `=` means something */
const HIGHLIGHT = /(?<!\\)\\=(?==*[^=\s])/g;
/** `[label]` with nothing after it that would make it a link, a footnote, a task or a definition */
const PLAIN_LABEL = /(?<!\\)\\\[(?!\^|[ xX]\])([^\]\n]*)\](?![:([])/g;
/** a `[` that closes in a later part of the paragraph, if at all */
const OPEN_BRACKET = /(?<!\\)\\\[(?=[^\]\n]*$)/g;

/** `[!NOTE]`, `[[page]]`, `==marked==` and `#tag` mean nothing in Markdown itself, but they do in other apps */
function keepForeignSyntax(text: string, isFree: (label: string) => boolean): string {
  const plainUnderscores = (target: string): string => target.replace(/(?<=[\p{L}\p{N}])\\_(?=[\p{L}\p{N}])/gu, '_');
  return text
    .replace(ALERT, (all, kind: string) => (isFree(`!${kind}`) ? `[!${kind}]` : all))
    .replace(WIKI_LINK, (all, target: string) => (isFree(target) ? `[[${plainUnderscores(target)}]]` : all))
    .replace(TAG, '#')
    .replace(HIGHLIGHT, '=');
}

/** Text before bold, a link or code used to be written without any `\`; only those that change its meaning are new. */
function dropHarmlessBrackets(text: string, isFree: (label: string) => boolean): string {
  const out = text.replace(PLAIN_LABEL, (all, label: string) => (isFree(label) ? `[${label}]` : all));
  return ADDRESS.test(out) ? out : out.replace(OPEN_BRACKET, '[');
}

/** «$5 تا 10$»: a `$` that opens and a later one that is no price make a formula, also when the later one is escaped */
const MAKES_FORMULA = /\$(?=\S)[^\n]*\$(?!\d)/;
const formulaParts = new WeakSet<Text>();
const escapeDollars = (text: string): string => text.replace(/\\[\s\S]|\$/g, (found) => (found === '$' ? '\\$' : found));

function textsIn(children: readonly RootContent[]): Text[] {
  return children.flatMap((child) => (child.type === 'text' ? [child] : 'children' in child ? textsIn(child.children) : []));
}

function markFormulaParts(children: readonly RootContent[]): void {
  const texts = textsIn(children);
  if (MAKES_FORMULA.test(texts.map((text) => text.value).join(''))) texts.forEach((text) => formulaParts.add(text));
}

const harmlessTildes = new WeakSet<Text>();
function markHarmlessTildes(children: readonly RootContent[]): void {
  const texts = textsIn(children).filter((text) => text.value.includes('~'));
  if (texts.length && tildesAreHarmless(children)) texts.forEach((text) => harmlessTildes.add(text));
}
const freeTildes = (text: string): string => text.replace(/(?<!\\)((?:\\\\)*)\\~/g, '$1~');

/** a web address as Markdown finds it in text, up to where it ends */
const ADDRESS = /(?:(?<![a-z])https?:\/\/|(?<![^\s(*_~[\]])www\.)[\p{L}\p{N}][^\s<|\u060C\u061B\u061F\u06D4\u00AB\u00BB]*/iu;
const ADDRESSES = new RegExp(ADDRESS, 'giu');
const AFTER_ADDRESS = /[!"&'),.:;?\]*_~}\u2019\u201D\u2026]+$/;

/** Escapes text, but not the addresses in it: Markdown reads those as they stand, so `?a=1\&b=2` would keep its `\`. */
function escapeAround(words: string, state: State, info: Info, dollars: boolean): string {
  const escape = (text: string, before: string, after: string): string => {
    const safe = state.safe(text, { ...info, before, after, encode: [] });
    return dollars ? escapeDollars(safe) : safe;
  };
  if (!/:\/\/|www\./i.test(words)) return escape(words, info.before, info.after);
  let out = '', from = 0, before = info.before;
  for (const match of words.matchAll(ADDRESSES)) {
    const address = match[0].replace(AFTER_ADDRESS, '');
    out += escape(words.slice(from, match.index), before, address.charAt(0)) + address;
    from = match.index + address.length;
    before = address.slice(-1);
  }
  return out + escape(words.slice(from), before, info.after);
}

/** nothing Markdown could read as anything else: no ASCII punctuation, line break or space in front (most text, and big files are slow to check) */
const PLAIN_WORDS = /^[^\s!-/:-@[-`{-~][^\t\r\n!-/:-@[-`{-~]*$/;

const writeText: Handle = (node: Text, parent, state, info) => {
  const text = escapeText(node, parent, state, info);
  return harmlessTildes.has(node) ? freeTildes(text) : text;
};

/** Milkdown writes text that ends in a space as it is: `[1]: ` before a link became a link definition and was gone. */
const escapeText: Handle = (node: Text, _parent, state, info) => {
  const words = node.value.trimEnd();
  const space = node.value.slice(words.length);
  if (!words || PLAIN_WORDS.test(words)) return words + space;
  const inside: Info = { ...info, after: space.charAt(0) || info.after };
  // the text of a link: a `]` counts there, and an address is not one of its own
  if (state.stack.includes('label')) return state.safe(words, { ...inside, encode: [] }) + space;
  const labels = keptLabels.get(state);
  const isFree = (label: string): boolean => !labels?.has(definitionLabel(label));
  const escaped = escapeAround(words, state, inside, formulaParts.has(node));
  if (!escaped.includes('\\')) return escaped + space;
  const text = keepForeignSyntax(escaped, isFree);
  return (space && !/[*_\\]/.test(words) ? dropHarmlessBrackets(text, isFree) : text) + space;
};

// ---------- the whole page ----------

/** the package's own bold and italic, with the marker the file was written with; it checks that they open and close */
const markHandler = (type: Mark['type'], size: number, own: Handle): Handle => Object.assign<Handle, object>((...args) => own(...args), {
  attention: (node: Marked) => ({ construct: type, markers: node.marker === '_' ? ['_', '*'] : ['*', '_'], sizes: [size] }),
  peek: (node: Marked) => node.marker ?? '*',
});

/** `~~` or `~`, which open and close by the same rules as bold */
const tildeHandler = (sizeOf: (node: Struck) => number): Handle => Object.assign<Handle, object>(
  (node: PhrasingContent, _parent, state, info) => state.containerPhrasing({ type: 'paragraph', children: [node] }, info), {
    attention: (node: Struck) => ({ construct: 'strikethrough', markers: ['~'], sizes: [sizeOf(node)] }),
    peek: () => '~',
  });

const writeSimpleTag: Handle = (node: SimpleTag, _parent, state, info) => {
  const tracker = state.createTracker(info);
  const open = tracker.move(`<${node.tag}>`);
  const words = tracker.move(state.containerPhrasing({ type: 'paragraph', children: node.children }, { ...tracker.current(), before: '>', after: '<' }));
  return open + words + tracker.move(`</${node.tag}>`);
};

const writeRoot: Handle = (node: Root, _parent, state, info) => {
  keptLabels.set(state, labelsOf(node));
  settleSimpleTags(node);
  writeLineTags(node);
  settleTildes(node);
  visitParents(node, (part) => {
    if (hasMarks(part.children)) part.children = movePunctuationOut(part.children);
    if (part.type === 'paragraph' || part.type === 'heading' || part.type === 'tableCell') {
      markFormulaParts(part.children);
      markHarmlessTildes(part.children);
    }
  });
  return state.containerFlow(node, info);
};

const writeDefinitionLine: Handle = (node: DefinitionLine) => node.value;
/** a list of sources stays a list, without empty lines between its rows */
const joinDefinitionLines: Join = (left, right) => (left.type === 'definitionLine' && right.type === 'definitionLine' ? 0 : undefined);

/** Milkdown's settings for writing Markdown, with Fedo's own handlers */
export const withFedoWriter = (options: Options): Options => ({
  ...options,
  handlers: {
    ...options.handlers,
    root: writeRoot, text: writeText, definitionLine: writeDefinitionLine,
    strong: markHandler('strong', 2, defaultHandlers.strong), emphasis: markHandler('emphasis', 1, defaultHandlers.emphasis),
    delete: tildeHandler(struckSize), subscript: tildeHandler(() => 1), simpleTag: writeSimpleTag,
  },
  join: [...(options.join ?? []), joinDefinitionLines],
});
