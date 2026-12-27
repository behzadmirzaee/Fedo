// The name a document without a file gets from its own beginning. Pure text work: no DOM, no app state.
import { frontMatterEntries, splitFrontMatter } from './front-matter.js';
import { withoutSimpleTags } from './simple-tags.js';

const NAME_MAX = 60;
const HAS_CONTENT = /[\p{L}\p{N}\p{Extended_Pictographic}]/u;
/** Windows keeps these for devices: no file can have one of them as its name */
const RESERVED = /^(?:con|prn|aux|nul|com\d|lpt\d)(?:\.|$)/i;
const DIRECTION_MARKS = /\p{Bidi_Control}|\ufeff/gu;
/** what a name should not end with once it is cut */
const LOOSE_END = /(?:[\s.,،؛;:-]|\p{Join_Control})+$/u;

const FENCE = /^\s*(?:>\s?)*(`{3,}|~{3,})/;
const TABLE_ROW = /^\s*(?:>\s?)*\|/;
const RULE = /^\s*(?:[-*_]\s*){3,}$/;
const DEFINITION = /^\s{0,3}\[[^\]]+\]:\s/;
const LINE_START = /^(?:\s*(?:>|[-*+]\s|\d+[.)]\s))+/;
const HEADING = /^\s*#{1,6}\s+(.*?)(?:\s+#+)?\s*$/;

/** a typed name without what a file name cannot have */
export const cleanName = (n: string): string => n.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/[. ]+$/, '');

// an escaped sign is text: it waits in the private use area while the real signs are taken out
const PRIVATE = 0xe000;
const hideEscaped = (line: string): string => line.replace(/\\([!-/:-@[-`{-~])/g, (_all, sign: string) => String.fromCharCode(PRIVATE + sign.charCodeAt(0)));
const showEscaped = (line: string): string => line.replace(/[\ue021-\ue07e]/g, (sign) => String.fromCharCode(sign.charCodeAt(0) - PRIVATE));

function withoutLineMarks(line: string): string {
  const text = line.replace(LINE_START, '').replace(/^\s*\[[ xX]\]\s/, '').replace(/^\s*\[!\w+\][+-]?/, '');
  return HEADING.exec(text)?.[1] ?? text;
}

/** one line of Markdown as plain text */
function plainLine(line: string): string {
  return showEscaped(withoutLineMarks(hideEscaped(withoutSimpleTags(line)))
    .replace(/<((?:https?|mailto):[^>\s]+)>/gi, '$1')
    .replace(/<\/?[a-z][^>]*>/gi, ' ')
    .replace(/!\[\[[^\]]*\]\]|!\[[^\]]*\]\((?:<[^>]*>|[^)]*)\)/g, '')
    .replace(/\[\^[^\]]+\]/g, '')
    .replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1')
    .replace(/\[([^\]]*)\]\((?:<[^>]*>|[^)]*)\)/g, '$1')
    .replace(/(\*\*|__|~~|==|`+)(.*?)\1/g, '$2')
    .replace(/(?<!~)~([\p{L}\p{N}]+)~(?!~)/gu, '$1')
    .replace(/(^|[^\p{L}\p{N}])([*_])([^*_]+)\2(?![\p{L}\p{N}])/gu, '$1$3')
    .replace(/&(?:#x20|nbsp);/gi, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&'));
}

function shorten(name: string): string {
  if (name.length <= NAME_MAX) return name;
  const cut = name.slice(0, NAME_MAX + 1);
  const space = cut.lastIndexOf(' ');
  // one long word: never end on half of an emoji
  return space > 0 ? cut.slice(0, space) : cut.slice(0, NAME_MAX).replace(/[\ud800-\udbff]$/, '');
}

/** a line of plain text as a name, or null when nothing readable is left */
function asName(text: string): string | null {
  const name = shorten(cleanName(text.replace(DIRECTION_MARKS, ''))).replace(LOOSE_END, '');
  return HAS_CONTENT.test(name) && !RESERVED.test(name) ? name : null;
}

/** one line at a time: a long document is not read to its end for its first words */
function* linesOf(text: string): Generator<string> {
  let from = 0;
  while (from < text.length) {
    const end = text.indexOf('\n', from);
    const to = end < 0 ? text.length : end;
    yield text.slice(from, to).replace(/\r$/, '');
    from = to + 1;
  }
}

const ONE_LINE_BLOCK = /^\s*(?:\$\$.*\$\$|<!--.*-->\s*$)/;
/** when code, a formula or a comment starts on this line and goes on: tells whether a later line ends it */
function blockEnd(line: string): ((later: string) => boolean) | null {
  if (ONE_LINE_BLOCK.test(line)) return null;
  const fence = FENCE.exec(line)?.[1];
  if (fence) return (later) => { const end = /^\s*(?:>\s?)*(`{3,}|~{3,})\s*$/.exec(later)?.[1]; return !!end?.startsWith(fence); };
  if (/^\s*\$\$/.test(line)) return (later) => later.includes('$$');
  if (/^\s*<!--/.test(line)) return (later) => later.includes('-->');
  return null;
}

const titleProperty = (frontMatter: string): string | undefined =>
  frontMatterEntries(frontMatter).find(({ key, editable }) => editable && key.toLowerCase() === 'title')?.value;

/**
 * The document's `title` property, or its first readable line, heading or not.
 * @returns null when it has neither
 */
export function nameFromText(md: string): string | null {
  const { frontMatter, body } = /^\uFEFF?---/.test(md) ? splitFrontMatter(md) : { frontMatter: '', body: md };
  const title = frontMatter && asName(titleProperty(frontMatter) ?? '');
  if (title) return title;
  let ends: ((later: string) => boolean) | null = null;
  for (const line of linesOf(body)) {
    if (ends) { if (ends(line)) ends = null; continue; }
    ends = blockEnd(line);
    if (ends || ONE_LINE_BLOCK.test(line) || TABLE_ROW.test(line) || RULE.test(line) || DEFINITION.test(line)) continue;
    const name = asName(plainLine(line));
    if (name) return name;
  }
  return null;
}
