// Persian text inside a line of code. The line keeps its left-to-right order; every string, comment and value that
// holds Persian reads right to left in its own place. Pure text in, ranges out.
import { RTL_LETTER, dirOfCode } from './text-direction.js';
import type { TextRange } from './ltr-phrases.js';

const COMMENT = String.raw`(?<![:\w])\/\/+|\/\*+|<!--|(?<=^\s*)\*(?=\s)|(?<=^|\s)(?:#+|--)(?=\s|[\u0600-\u06ff])`;
const STRING = String.raw`"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|\`(?:[^\`\\]|\\.)*\``;
const TOKEN_RE = new RegExp(`(?<comment>${COMMENT})|(?<string>${STRING})`, 'g');
const COMMENT_END = /\s*(?:\*\/|-->)?\s*$/;

/** where bare text can start: a new line, a value («title: سلام»), the inside of a tag */
const BARE_TEXT_RE = /(^>|<[^<>]*>|^[\s*-]*(?:[\w.-]+\s*[:=]\s*)?|[=|]\s*)([^=;{}<>\\|]+)/g;
const STARTS_PERSIAN = /^[0-9۰-۹\s.,٪«([–-]*[\u0620-\u06d3]/;
/** Persian words among code, with the number they start with: left alone, «سن = 18» and «'۱۸ تا ۳۰'» turn around */
const WORDS_RE = /(?:[0-9۰-۹][0-9۰-۹\s.,٪–-]*)?[\u0620-\u06d3\u200c](?:[^A-Za-z=;{}<>\\"'`()[\],]*[\u0600-\u06ff])?/g;

function trimmed(text: string, offset: number): TextRange {
  const from = offset + text.length - text.trimStart().length;
  return [from, Math.max(from, offset + text.trimEnd().length)];
}

function bareText(code: string, offset: number): TextRange[] {
  const out: TextRange[] = [];
  for (const m of code.matchAll(BARE_TEXT_RE)) {
    const start = m[1] ?? '', text = (m[2] ?? '').replace(/[\s,]+$/, '');
    if (!RTL_LETTER.test(text) || !(start.endsWith('>') || STARTS_PERSIAN.test(text))) continue;
    out.push(trimmed(text, offset + m.index + start.length));
  }
  if (out.length) return out;
  return [...code.matchAll(WORDS_RE)].map((m): TextRange => [offset + m.index, offset + m.index + m[0].length]);
}

/** a string or a comment: one text as a whole, unless it is code itself */
const wholeText = (text: string, offset: number): TextRange[] => (dirOfCode(text) === 'rtl' ? [trimmed(text, offset)] : bareText(text, offset));

/** The Persian texts in one line of code. */
export function persianInCode(line: string): TextRange[] {
  if (!RTL_LETTER.test(line)) return [];
  const out: TextRange[] = [];
  let at = 0;
  for (const m of line.matchAll(TOKEN_RE)) {
    const end = m.index + m[0].length;
    out.push(...bareText(line.slice(at, m.index), at));
    at = end;
    if (m.groups?.comment) {
      out.push(...wholeText(line.slice(end).replace(COMMENT_END, ''), end));
      return out;
    }
    out.push(...wholeText(m[0].slice(1, -1), m.index + 1));
  }
  return [...out, ...bareText(line.slice(at), at)];
}
