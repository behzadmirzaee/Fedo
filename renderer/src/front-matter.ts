/** A Markdown file split into its YAML front matter (kept byte for byte) and the rest */
export interface FrontMatterSplit {
  readonly frontMatter: string;
  readonly body: string;
}

export interface FrontMatterEntry {
  readonly key: string;
  readonly value: string;
}

const OPENING = /^﻿?---[ \t]*$/;
const CLOSING = /^(?:---|\.\.\.)[ \t]*$/;
const KEY_LINE = /^([A-Za-z0-9_][\w .-]*?)[ \t]*:(?:[ \t]+(.*))?$/;
const NESTED_LINE = /^(?:[ \t]+\S|-(?:[ \t]|$))/;
const COMMENT_LINE = /^#/;
const BLANK_LINE = /^[ \t]*$/;

function isYamlLine(line: string): boolean {
  return BLANK_LINE.test(line) || KEY_LINE.test(line) || NESTED_LINE.test(line) || COMMENT_LINE.test(line);
}

/** Lines with their own line endings, so joining them gives the text back exactly */
function linesWithEnds(text: string): string[] {
  return text.match(/[^\n]*\n|[^\n]+$/g) ?? [];
}

const stripEol = (line: string): string => line.replace(/\r?\n$/, '');

/**
 * Front matter counts only when `---` is the very first line, a closing `---` or `...` follows,
 * and every line between them is `key: value` YAML that starts with a key. Anything else is body.
 */
export function splitFrontMatter(text: string): FrontMatterSplit {
  const none = { frontMatter: '', body: text };
  const lines = linesWithEnds(text);
  const first = lines[0];
  if (first == null || !first.endsWith('\n') || !OPENING.test(stripEol(first))) return none;
  let close = -1;
  for (let i = 1; i < lines.length; i++) {
    const line = stripEol(lines[i] ?? '');
    if (CLOSING.test(line)) { close = i; break; }
    if (!isYamlLine(line)) return none;
  }
  if (close < 0) return none;
  const inner = lines.slice(1, close).map(stripEol);
  const firstFilled = inner.find((line) => !BLANK_LINE.test(line));
  if (firstFilled == null || !KEY_LINE.test(firstFilled)) return none;
  let end = close + 1;
  while (end < lines.length && BLANK_LINE.test(stripEol(lines[end] ?? ''))) end++;
  return { frontMatter: lines.slice(0, end).join(''), body: lines.slice(end).join('') };
}

/** The whole file again: front matter exactly as it was, then the body */
export function joinFrontMatter(frontMatter: string, body: string): string {
  if (!frontMatter) return body;
  if (frontMatter.endsWith('\n')) return frontMatter + body;
  return body ? `${frontMatter}\n${body}` : frontMatter;
}

function unquote(value: string): string {
  const v = value.trim();
  const quoted = /^"(.*)"$/.exec(v) ?? /^'(.*)'$/.exec(v);
  return quoted?.[1] ?? v;
}

/** Top-level `key: value` pairs for display; nested lines are shown under their key as written */
export function frontMatterEntries(frontMatter: string): FrontMatterEntry[] {
  const out: { key: string; lines: string[] }[] = [];
  const lines = linesWithEnds(frontMatter).map(stripEol);
  for (const line of lines.slice(1)) {
    if (CLOSING.test(line)) break;
    if (BLANK_LINE.test(line) || COMMENT_LINE.test(line)) continue;
    const m = KEY_LINE.exec(line);
    if (m?.[1] != null) { out.push({ key: m[1], lines: m[2] ? [unquote(m[2])] : [] }); continue; }
    out.at(-1)?.lines.push(line.trim());
  }
  return out.map(({ key, lines: values }) => ({ key, value: values.join('\n') }));
}
