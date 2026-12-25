/** A Markdown file split into its YAML front matter (kept byte for byte) and the rest */
export interface FrontMatterSplit {
  readonly frontMatter: string;
  readonly body: string;
}

/** One top-level `key: value` of the front matter, as shown in the properties table */
export interface FrontMatterEntry {
  readonly key: string;
  readonly value: string;
  /** false for nested maps and block text, which are edited in source view */
  readonly editable: boolean;
}

type Quote = '"' | "'" | '';
type EntryKind = 'text' | 'list' | 'other';

interface ParsedEntry {
  readonly key: string;
  readonly value: string;
  readonly kind: EntryKind;
  readonly quote: Quote;
  readonly listIndent: string;
  /** line range of the entry, the key line and its nested lines */
  readonly start: number;
  readonly end: number;
}

const OPENING = /^\uFEFF?---[ \t]*$/;
const CLOSING = /^(?:---|\.\.\.)[ \t]*$/;
const KEY = /^[\p{L}\p{N}_][\p{L}\p{M}\p{N}_ .\u200c-]*$/u;
const KEY_LINE = /^([\p{L}\p{N}_][\p{L}\p{M}\p{N}_ .\u200c-]*?)[ \t]*:(?:[ \t]+(.*))?$/u;
/** a key Fedo keeps but does not edit: quoted, or with characters such as : / $ @; an address is no key */
const OTHER_KEY_LINE = /^(?!\w+:\/\/)("[^"]+"|'[^']+'|[$@]?[\p{L}\p{N}_][^\s:]*(?::[^\s:]+)*)[ \t]*:(?:[ \t]+(.*))?$/u;
const NESTED_LINE = /^(?:[ \t]+\S|-(?:[ \t]|$))/;
const LIST_ITEM = /^([ \t]*-[ \t]+)(.*)$/;
const COMMENT_LINE = /^#/;
const BLANK_LINE = /^[ \t]*$/;
const LIST_SEPARATOR = /[,،]/;
const PLAIN_UNSAFE_START = /^[-?:,[\]{}#&*!|>'"%@`]/;

interface KeyLine {
  readonly key: string;
  readonly raw: string;
  readonly known: boolean;
}

function readKeyLine(line: string): KeyLine | null {
  const known = KEY_LINE.exec(line);
  const m = known ?? OTHER_KEY_LINE.exec(line);
  if (!m?.[1]) return null;
  return { key: known ? m[1] : m[1].replace(/^(["'])(.*)\1$/, '$2'), raw: m[2] ?? '', known: known != null };
}

function isYamlLine(line: string): boolean {
  return BLANK_LINE.test(line) || readKeyLine(line) != null || NESTED_LINE.test(line) || COMMENT_LINE.test(line);
}

/** Lines with their own line endings, so joining them gives the text back exactly */
function linesWithEnds(text: string): string[] {
  return text.match(/[^\n]*\n|[^\n]+$/g) ?? [];
}

const stripEol = (line: string): string => line.replace(/\r?\n$/, '');

/**
 * Front matter counts only when `---` is the very first line, a closing `---` or `...` follows,
 * and every line between them is `key: value` YAML that starts with a key, after comments if there are any.
 * Nothing at all between them counts too. Anything else is body.
 */
export function splitFrontMatter(text: string): FrontMatterSplit {
  const none = { frontMatter: '', body: text };
  const lines = linesWithEnds(text);
  const opening = lines[0];
  if (!opening?.endsWith('\n') || !OPENING.test(stripEol(opening))) return none;
  let close = -1;
  for (let i = 1; i < lines.length; i++) {
    const line = stripEol(lines[i] ?? '');
    if (CLOSING.test(line)) { close = i; break; }
    if (!isYamlLine(line)) return none;
  }
  if (close < 0) return none;
  const inner = lines.slice(1, close).map(stripEol);
  const filled = inner.filter((line) => !BLANK_LINE.test(line));
  const first = filled.find((line) => !COMMENT_LINE.test(line));
  if (filled.length > 0 && (first == null || !readKeyLine(first))) return none;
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

function readScalar(raw: string): { value: string; quote: Quote } {
  const v = raw.trim();
  if (v.length >= 2 && v.startsWith('"') && v.endsWith('"')) {
    return { value: v.slice(1, -1).replace(/\\(["\\])/g, '$1'), quote: '"' };
  }
  if (v.length >= 2 && v.startsWith("'") && v.endsWith("'")) {
    return { value: v.slice(1, -1).replace(/''/g, "'"), quote: "'" };
  }
  return { value: v, quote: '' };
}

function needsQuotes(value: string): boolean {
  if (value === '') return false;
  if (value !== value.trim()) return true;
  return PLAIN_UNSAFE_START.test(value) || value.includes(': ') || value.endsWith(':') || value.includes(' #');
}

/** A value written back in its old quote style; plain values get quotes only when YAML needs them */
function writeScalar(value: string, quote: Quote): string {
  if (quote === "'") return `'${value.replace(/'/g, "''")}'`;
  if (quote === '"' || needsQuotes(value)) return `"${value.replace(/["\\]/g, '\\$&')}"`;
  return value;
}

function closingIndex(lines: readonly string[]): number {
  for (let i = 1; i < lines.length; i++) if (CLOSING.test(stripEol(lines[i] ?? ''))) return i;
  return lines.length;
}

function entryEnd(lines: readonly string[], start: number, close: number): number {
  let end = start + 1;
  while (end < close) {
    const line = stripEol(lines[end] ?? '');
    if (NESTED_LINE.test(line)) { end++; continue; }
    if (!BLANK_LINE.test(line)) break;
    let next = end + 1;
    while (next < close && BLANK_LINE.test(stripEol(lines[next] ?? ''))) next++;
    if (next >= close || !NESTED_LINE.test(stripEol(lines[next] ?? ''))) break;
    end = next;
  }
  return end;
}

function parseEntry(lines: readonly string[], start: number, end: number, { key, raw, known }: KeyLine): ParsedEntry {
  const nested = lines.slice(start + 1, end).map(stripEol).filter((line) => !BLANK_LINE.test(line));
  const base = { key, start, end, listIndent: '' };
  if (!known) return { ...base, kind: 'other', quote: '', value: [readScalar(raw).value, ...nested.map((line) => line.trim())].filter(Boolean).join('\n') };
  if (nested.length === 0) return { ...base, kind: 'text', ...readScalar(raw) };
  const items = nested.map((line) => LIST_ITEM.exec(line));
  if (raw === '' && items.every((m) => m != null)) {
    const values = items.map((m) => readScalar(m[2] ?? '').value);
    return { ...base, kind: 'list', quote: '', value: values.join(', '), listIndent: items[0]?.[1] ?? '  - ' };
  }
  return { ...base, kind: 'other', quote: '', value: [raw, ...nested.map((line) => line.trim())].filter(Boolean).join('\n') };
}

function parseEntries(lines: readonly string[]): ParsedEntry[] {
  const close = closingIndex(lines);
  const out: ParsedEntry[] = [];
  let i = 1;
  while (i < close) {
    const line = readKeyLine(stripEol(lines[i] ?? ''));
    if (!line) { i++; continue; }
    const end = entryEnd(lines, i, close);
    out.push(parseEntry(lines, i, end, line));
    i = end;
  }
  return out;
}

/** Top-level properties for display, in file order */
export function frontMatterEntries(frontMatter: string): FrontMatterEntry[] {
  return parseEntries(linesWithEnds(frontMatter)).map(({ key, value, kind }) => ({ key, value, editable: kind !== 'other' }));
}

/** A key that keeps the front matter recognisable: letters (Persian too), digits, `_ . -`, spaces and ZWNJ; no colon */
export function isValidFrontMatterKey(key: string): boolean {
  return KEY.test(key.trim());
}

function lineEnding(frontMatter: string): string {
  return frontMatter.includes('\r\n') ? '\r\n' : '\n';
}

function entryLines(entry: ParsedEntry, key: string, value: string, eol: string): string[] {
  if (entry.kind === 'list') {
    const items = value.split(LIST_SEPARATOR).map((x) => x.trim()).filter(Boolean);
    if (items.length > 0) return [`${key}:${eol}`, ...items.map((item) => `${entry.listIndent}${writeScalar(item, '')}${eol}`)];
  }
  const scalar = writeScalar(value, entry.quote);
  return [scalar ? `${key}: ${scalar}${eol}` : `${key}:${eol}`];
}

/**
 * Change one property's key and/or value. Only that property's lines are rewritten; quote style
 * and list layout are kept. Nested maps and block text are left alone.
 */
export function editFrontMatterEntry(frontMatter: string, index: number, change: { key?: string; value?: string }): string {
  const lines = linesWithEnds(frontMatter);
  const entry = parseEntries(lines)[index];
  if (!entry || entry.kind === 'other') return frontMatter;
  const key = change.key?.trim() ?? entry.key;
  if (!isValidFrontMatterKey(key)) return frontMatter;
  const value = change.value ?? entry.value;
  if (key === entry.key && value === entry.value) return frontMatter;
  const replacement = entryLines(entry, key, value, lineEnding(frontMatter));
  return [...lines.slice(0, entry.start), ...replacement, ...lines.slice(entry.end)].join('');
}

/** Add an empty property just before the closing `---` */
export function addFrontMatterEntry(frontMatter: string, key: string): string {
  const name = key.trim();
  if (!isValidFrontMatterKey(name)) return frontMatter;
  const lines = linesWithEnds(frontMatter);
  const close = closingIndex(lines);
  const eol = lineEnding(frontMatter);
  const before = lines.slice(0, close);
  const last = before.at(-1);
  if (last != null && !last.endsWith('\n')) before[before.length - 1] = last + eol;
  return [...before, `${name}:${eol}`, ...lines.slice(close)].join('');
}

/** Remove one property; with none left, the whole front matter goes */
export function removeFrontMatterEntry(frontMatter: string, index: number): string {
  const lines = linesWithEnds(frontMatter);
  const entries = parseEntries(lines);
  const entry = entries[index];
  if (!entry) return frontMatter;
  if (entries.length === 1) return '';
  return [...lines.slice(0, entry.start), ...lines.slice(entry.end)].join('');
}
