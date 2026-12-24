// What a mouse selection that starts or ends on the edge of a phrase means. Shared by the document and the source view.
import type { TextRange } from './ltr-phrases.js';

/** The edge of a phrase is two places at once: its own first or last letter, and the end of it where the line goes on. */
export interface BidiEdge {
  /** the place beside the letter under the pointer */
  inner: number;
  /** the place at the other end of the phrase */
  outer: number;
}

export interface PhrasePress {
  /** where the selection starts, and its two meanings when that is the edge of a phrase */
  anchor: number;
  edge: BidiEdge | null;
  /** the phrase of that edge */
  phrase: TextRange | null;
  /** Shift + click */
  extending: boolean;
  /** the pointer is over the phrase the selection started on */
  overPhrase: boolean;
}

export const isInside = (pos: number, [from, to]: TextRange): boolean => pos > from && pos < to;
export const isEnd = (pos: number, { inner, outer }: BidiEdge): boolean => pos === inner || pos === outer;
const holds = ([from, to]: TextRange, [a, b]: TextRange): boolean => from <= a && b <= to;

export const spanOf = ({ inner, outer }: BidiEdge): TextRange => [Math.min(inner, outer), Math.max(inner, outer)];

/** the smallest of `phrases` (widest first) that reaches both places of an edge */
export const phraseOfEdge = (edge: BidiEdge, phrases: readonly TextRange[]): TextRange =>
  phrases.findLast((phrase) => holds(phrase, spanOf(edge))) ?? spanOf(edge);

/** Whether the pointer, at `pos` or on the edge of `phrase`, is over the phrase the selection started on. */
export function isOverPhrase(press: PhrasePress, pos: number, phrase: TextRange | null): boolean {
  if (!press.phrase) return false;
  return phrase ? holds(press.phrase, phrase) : isInside(pos, press.phrase);
}

/** Where the selection starts: `anchor` itself, or the right one of its two places. */
export function anchorAt(press: PhrasePress, anchor: number): number {
  if (!press.edge || !isEnd(anchor, press.edge)) return anchor;
  return press.overPhrase ? press.edge.inner : press.edge.outer;
}

/** The phrase the selection starts beside: the pointer went away from it, so none of its letters are selected. */
export const anchorBeside = (press: PhrasePress, anchor: number): TextRange | null =>
  press.edge && press.phrase && isEnd(anchor, press.edge) && !press.overPhrase ? press.phrase : null;

/** Where the selection ends when the pointer is on an edge of `phrase`. */
export function headAt(edge: BidiEdge, phrase: TextRange, press: PhrasePress): number {
  if (isInside(press.anchor, phrase) || (press.phrase && holds(phrase, press.phrase))) return edge.inner;
  if (press.extending && !press.edge && press.anchor === edge.outer) return edge.inner;
  return edge.outer;
}
