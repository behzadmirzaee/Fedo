// The parts of a selection that are translated one by one, so headings, lists, tables, pictures and formulas stay where they are.
import type { Mark, Node as DocNode } from '@milkdown/kit/prose/model';

export interface TextRange {
  from: number;
  to: number;
}
/** text without a break, a picture or a formula in it; `block` counts the paragraphs, headings and cells */
export interface Piece extends TextRange {
  text: string;
  block: number;
}
export interface Translation {
  ok: boolean;
  text?: string;
  src?: string | null;
  alts?: string[];
  error?: string;
  offline?: boolean;
}

const LETTER = /\p{L}/u;

/** code stays as it is, unless nothing else is selected */
export function piecesOf(doc: DocNode, ranges: readonly TextRange[], withCode = false): Piece[] {
  const pieces: Piece[] = [];
  let block = -1;
  for (const range of ranges) {
    doc.nodesBetween(range.from, range.to, (node, pos) => {
      if (!node.isTextblock) return true;
      if (node.type.spec.code && !withCode) return false;
      block++;
      let open = false;
      node.forEach((child, offset) => {
        const from = Math.max(range.from, pos + 1 + offset);
        const to = Math.min(range.to, pos + 1 + offset + child.nodeSize);
        if (from >= to) return;
        if (!child.isText) { open = false; return; }
        const text = doc.textBetween(from, to);
        const last = pieces.at(-1);
        if (open && last) { last.text += text; last.to = to; } else pieces.push({ from, to, text, block });
        open = true;
      });
      return false;
    });
  }
  // the spaces around a piece are not translated
  const trimmed = pieces.map((piece) => {
    const start = piece.text.length - piece.text.trimStart().length;
    const text = piece.text.trim();
    return { ...piece, text, from: piece.from + start, to: piece.from + start + text.length };
  }).filter(({ text }) => text);
  const words = trimmed.filter(({ text }) => LETTER.test(text));
  if (words.length) return words;
  return withCode ? trimmed : piecesOf(doc, ranges, true);
}

/** the marks all letters of the piece have: a bold heading stays bold */
export function marksOf(doc: DocNode, { from, to }: TextRange): { all: readonly Mark[]; mixed: boolean } {
  const sets: (readonly Mark[])[] = [];
  doc.nodesBetween(from, to, (node) => { if (node.isText) sets.push(node.marks); });
  const has = (marks: readonly Mark[], mark: Mark): boolean => marks.some((other) => other.eq(mark));
  const all = (sets[0] ?? []).filter((mark) => sets.every((marks) => has(marks, mark)));
  return { all, mixed: sets.some((marks) => marks.length !== all.length) };
}

/** `texts[i]` belongs to `pieces[i]`; one line for each block */
export function linesOf(pieces: readonly Piece[], texts: readonly string[]): string[] {
  const lines: string[] = [];
  pieces.forEach((piece, i) => {
    const text = texts[i] ?? '';
    const before = pieces[i - 1]?.block === piece.block ? lines.pop() : undefined;
    lines.push(before === undefined ? text : `${before} ${text}`);
  });
  return lines;
}

/** a text longer than one request, cut after a sentence or at least between two words */
export function cutLong(text: string, max: number): string[] {
  const parts: string[] = [];
  let rest = text;
  while (rest.length > max) {
    const head = rest.slice(0, max);
    const sentence = Math.max(...['. ', '! ', '? ', '؟ ', '؛ '].map((end) => head.lastIndexOf(end) + 1));
    const at = sentence > max / 3 ? sentence : head.lastIndexOf(' ') > 0 ? head.lastIndexOf(' ') : max;
    parts.push(rest.slice(0, at));
    rest = rest.slice(at).trimStart();
  }
  return [...parts, rest];
}

/**
 * Translates every text, several in one request where they fit. `goOn` gets the language that was found and
 * can end the work (then null comes back). The first failure is the answer to all: nothing is left half done.
 */
export async function translateAll(texts: readonly string[], ask: (text: string) => Promise<Translation>, goOn: (src: string | null) => boolean, max: number): Promise<(Translation & { texts: string[] }) | null> {
  const lines = texts.flatMap((text, of) => cutLong(text, max).map((part) => ({ of, text: part })));
  const requests: (typeof lines)[] = [];
  let size = 0;
  for (const line of lines) {
    const last = requests.at(-1);
    if (last && size + line.text.length + 1 <= max) { last.push(line); size += line.text.length + 1; } else { requests.push([line]); size = line.text.length; }
  }
  const done: string[][] = texts.map(() => []);
  let first: Translation | null = null;
  while (requests.length) {
    const request = requests.shift() ?? [];
    const answer = await ask(request.map(({ text }) => text).join('\n'));
    first ??= answer;
    if (!answer.ok) return { ...answer, texts: [] };
    if (!goOn(first.src ?? null)) return null;
    const text = answer.text ?? '';
    const back = request.length > 1 ? text.replace(/\n+$/, '').split('\n').map((line) => line.trim()) : [text];
    if (back.length === request.length && back.every(Boolean)) request.forEach(({ of }, i) => { done[of]?.push(back[i] ?? ''); });
    else {
      // the lines did not come back one for one: ask for each half
      const half = Math.ceil(request.length / 2);
      if (request.length === 1) return { ok: false, texts: [] };
      requests.unshift(request.slice(0, half), request.slice(half));
    }
  }
  return { ...first, ok: true, texts: done.map((parts) => parts.join(' ')) };
}
