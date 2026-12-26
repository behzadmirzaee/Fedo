/**
 * Heading jumps. Digits on the number row or the numpad pick a heading.
 * A digit within HEADING_DIGIT_GAP_MS is appended, so 1 then 1 is heading 11.
 * A dot starts the next part, so 2, then ., then 1 is the first subheading under 2.
 * Left steps to the previous heading and right to the next, in document order.
 * Up and down stay free so the page can still scroll.
 */
import { splitFrontMatter } from './front-matter.js';
import { replaceLineTags } from './line-tags.js';

/** Keys typed at least this close together belong to one heading number. */
export const HEADING_DIGIT_GAP_MS = 500;

export interface MdHeading {
  level: number;
  text: string;
  line: number;
}

/** One heading number being typed, such as 2.1, and when the latest key arrived. */
export interface HeadingDigitSeq {
  /** Parts of the number. [2, 1] is heading 2.1. */
  parts: number[];
  /** The next digit starts another part, because a dot was just typed. */
  afterDot: boolean;
  at: number;
}

/** A digit, or the dot that separates 2 from 1 in 2.1. */
export type HeadingSeqKey = { kind: 'digit'; digit: number } | { kind: 'dot' };

const DIGIT_KEY = /^(?:Digit|Numpad)(\d)$/;
const DOT_KEY = new Set(['.', '\u066B', '\u06D4']);

/** 0–9 from the number row or the numpad, or null when `code` is not a digit key. */
export function headingDigitFromCode(code: string): number | null {
  const digit = DIGIT_KEY.exec(code)?.[1];
  if (digit == null) return null;
  return Number(digit);
}

/** The period between the parts of a heading number, on the main keyboard or the numpad. */
export function isHeadingDot(code: string, key: string): boolean {
  return code === 'Period' || code === 'NumpadDecimal' || DOT_KEY.has(key);
}

/**
 * Fold a digit or a dot into the number being typed. A key within `gap` ms continues it.
 * A later key starts a new number. Zero never starts a number or a part after a dot.
 */
export function nextHeadingSequence(prev: HeadingDigitSeq | null, key: HeadingSeqKey, now: number, gap: number): HeadingDigitSeq | null {
  const live = prev != null && now - prev.at <= gap ? prev : null;
  if (key.kind === 'dot') {
    if (live == null || live.afterDot) return null;
    return { parts: live.parts, afterDot: true, at: now };
  }
  if (live != null) {
    if (live.afterDot) {
      if (key.digit === 0) return null;
      return { parts: [...live.parts, key.digit], afterDot: false, at: now };
    }
    const parts = live.parts.slice();
    const last = parts[parts.length - 1];
    if (last == null) return null;
    parts[parts.length - 1] = last * 10 + key.digit;
    return { parts, afterDot: false, at: now };
  }
  if (key.digit === 0) return null;
  return { parts: [key.digit], afterDot: false, at: now };
}

/**
 * Heading numbers from each item's parent index. −1 is a top-level heading.
 * The first subheading under heading 2 is [2, 1].
 */
export function headingNumbers(parents: readonly number[]): number[][] {
  const parts: number[][] = [];
  const counts = new Map<number, number>();
  for (let i = 0; i < parents.length; i++) {
    const parent = parents[i];
    if (parent == null) {
      parts.push([]);
      continue;
    }
    const n = (counts.get(parent) ?? 0) + 1;
    counts.set(parent, n);
    if (parent < 0) {
      parts.push([n]);
      continue;
    }
    const base = parts[parent];
    parts.push(base == null || base.length === 0 ? [n] : [...base, n]);
  }
  return parts;
}

/** A spreadsheet-style letter for a position counted from 1: a, b, … z, aa, ab. */
export function headingLetter(n: number): string {
  let rest = Math.max(1, Math.floor(n));
  let out = '';
  while (rest > 0) {
    const r = (rest - 1) % 26;
    out = String.fromCharCode(97 + r) + out;
    rest = Math.floor((rest - 1) / 26);
  }
  return out;
}

/** Index of the heading whose number is `parts`, or null when none matches. */
export function headingIndexForParts(numbers: readonly (readonly number[])[], parts: readonly number[]): number | null {
  for (let i = 0; i < numbers.length; i++) {
    const n = numbers[i];
    if (n == null || n.length !== parts.length) continue;
    let same = true;
    for (let j = 0; j < parts.length; j++) {
      if (n[j] !== parts[j]) { same = false; break; }
    }
    if (same) return i;
  }
  return null;
}

/** −1 for the previous heading (ArrowLeft), +1 for the next (ArrowRight). */
export function headingStepFromKey(key: string): -1 | 1 | null {
  if (key === 'ArrowLeft') return -1;
  if (key === 'ArrowRight') return 1;
  return null;
}

/**
 * Index of the last heading whose top is at or above `line` (px from the top of the
 * scrollport). −1 when every measured heading is still below that line.
 */
export function headingIndexAt(offsets: readonly (number | null)[], line: number): number {
  let active = -1;
  for (let i = 0; i < offsets.length; i++) {
    const y = offsets[i];
    if (y == null) continue;
    if (y <= line) active = i;
    else break;
  }
  return active;
}

/** Where a step lands, or null when it would leave the list. */
export function headingAfterStep(active: number, count: number, step: -1 | 1): number | null {
  if (count <= 0) return null;
  const next = active + step;
  if (next < 0 || next >= count) return null;
  return next;
}

/** ATX headings in Markdown, skipping fenced code. `line` is 0-based. */
export function sourceHeadings(md: string): MdHeading[] {
  const out: MdHeading[] = [];
  const lines = md.split('\n');
  let inCode = false;
  const frontMatterLines = splitFrontMatter(md).frontMatter.split('\n').length - 1;
  for (let i = frontMatterLines; i < lines.length; i++) {
    const line = lines[i];
    if (line == null) continue;
    if (/^\s*(```|~~~)/.test(line)) { inCode = !inCode; continue; }
    if (inCode) continue;
    const m = /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(line);
    const marks = m?.[1];
    const text = m?.[2] && replaceLineTags(m[2], '\n');
    if (marks == null || text == null) continue;
    out.push({ level: marks.length, text, line: i });
  }
  return out;
}
