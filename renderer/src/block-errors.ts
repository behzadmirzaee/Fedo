// Turns the raw parser errors of Mermaid and KaTeX into something a reader can act on: what kind of
// problem it is and where. The wording itself lives in the i18n files.

export type BlockError =
  | { kind: 'unclosed'; line: number | null; mark: string; near: string }
  | { kind: 'unknown'; name: string }
  | { kind: 'incomplete' }
  | { kind: 'line'; line: number }
  | { kind: 'other' };
/** the faulty part of the source, as offsets */
export interface ErrorSpan { from: number; to: number }
export interface SourceError { error: BlockError; span: ErrorSpan | null }

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
const messageOf = (err: unknown): string => (err instanceof Error ? err.message : String(err));

const PAIRS: Readonly<Record<string, string>> = { '[': ']', '(': ')', '{': '}' };

/** the closing bracket a line still needs, if one was opened and never closed */
export function missingBracket(line: string): string | null {
  const open: string[] = [];
  let quoted = false;
  for (const ch of line) {
    if (ch === '"') { quoted = !quoted; continue; }
    if (quoted) continue;
    const close = PAIRS[ch];
    if (close) open.push(close);
    else if (open.length && ch === open[open.length - 1]) open.pop();
  }
  return open[open.length - 1] ?? null;
}

/**
 * The line Mermaid stopped at, or null when it can't be trusted: Mermaid strips comments, directives and
 * front matter first, so its own count is off for a source that has them. The number in its message is the
 * end of the token it failed on; the start (in `hash`) is the line the writer sees.
 */
function mermaidLine(code: string, err: unknown): number | null {
  if (/%%|^\s*---/m.test(code)) return null;
  const hash = isRecord(err) ? err.hash : null;
  const loc = isRecord(hash) ? hash.loc : null;
  const fromHash = isRecord(loc) ? loc.first_line : null;
  const n = typeof fromHash === 'number' ? fromHash : Number(/ on line (\d+)/.exec(messageOf(err))?.[1]);
  return Number.isInteger(n) && n >= 1 && n <= code.split('\n').length ? n : null;
}

export function mermaidError(code: string, err: unknown): SourceError {
  const line = mermaidLine(code, err);
  if (line === null) return { error: { kind: 'other' }, span: null };
  const lines = code.split('\n');
  const text = lines[line - 1] ?? '';
  const start = lines.slice(0, line - 1).reduce((n, l) => n + l.length + 1, 0);
  const span = text.trim() ? { from: start + text.length - text.trimStart().length, to: start + text.trimEnd().length } : null;
  const mark = missingBracket(text);
  return { error: mark ? { kind: 'unclosed', line, mark, near: '' } : { kind: 'line', line }, span };
}

/** offset of the last «{» that is never closed */
function openBrace(tex: string): number {
  const open: number[] = [];
  for (let i = 0; i < tex.length; i++) {
    if (tex[i] === '\\') { i++; continue; }
    if (tex[i] === '{') open.push(i);
    else if (tex[i] === '}') open.pop();
  }
  return open[open.length - 1] ?? -1;
}

export function latexError(tex: string, err: unknown): SourceError {
  const msg = messageOf(err);
  const at = isRecord(err) && typeof err.position === 'number' ? err.position : -1;
  const brace = openBrace(tex);
  if (brace >= 0) return { error: { kind: 'unclosed', line: null, mark: '}', near: tex.slice(brace + 1).trim().slice(-12) }, span: { from: brace, to: tex.length } };
  const unknown = /Undefined control sequence: (\\[A-Za-z]+|\\.)/.exec(msg)?.[1];
  if (unknown) {
    const from = Math.max(0, tex.indexOf(unknown));
    return { error: { kind: 'unknown', name: unknown }, span: { from, to: from + unknown.length } };
  }
  const span = at >= 0 && at < tex.length ? { from: at, to: Math.min(tex.length, at + 1) } : null;
  if (/end of input|'EOF'|Expected group/i.test(msg)) return { error: { kind: 'incomplete' }, span };
  return { error: { kind: 'other' }, span };
}
