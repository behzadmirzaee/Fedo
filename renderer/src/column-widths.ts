// How wide each table column should be: from its content, and after one of them is dragged.

/** what one column asks for, in pixels with its cell padding */
export interface ColumnNeed {
  /** the longest cell on one line */
  natural: number;
  /** the header on one line */
  header: number;
  /** the longest word, which would otherwise break in the middle (an address, a link) */
  word: number;
}

/** up to this width a column is «short» (a number, a date, a name): it is never wrapped */
const SHORT = 170;
/** from this width on it is clearly running text, not just a long name */
const LONG = 280;
/** a long text column stays at least this wide */
const TEXT_MIN = 150;
/** a longer header than this may wrap */
const HEADER_MAX = 260;
/** a longer word than this may break after all */
const WORD_MAX = 320;
/** narrower than this it holds a digit or two, and gets no spare room */
const TINY = 64;
/** the narrowest a column can be dragged */
export const DRAG_MIN = 44;

const sum = (list: readonly number[]): number => list.reduce((a, b) => a + b, 0);

/** short columns are never wrapped; long text ones wrap */
export const isShort = (n: ColumnNeed): boolean => n.natural <= SHORT;

/** the least a column needs to stay readable */
export const readableWidth = (n: ColumnNeed): number => (isShort(n) ? n.natural : Math.max(TEXT_MIN, Math.min(n.header, HEADER_MAX), Math.min(n.word, WORD_MAX)));

/** `amount` split by weight, in whole pixels that add up to it exactly */
function split(amount: number, weights: readonly number[]): number[] {
  const all = sum(weights);
  let left = amount, rest = all;
  return weights.map((w) => {
    if (rest <= 0 || w <= 0) return 0;
    const part = Math.round(left * w / rest);
    left -= part;
    rest -= w;
    return part;
  });
}

/** the spare room goes to long text; without any, to every column that is more than a digit or two, the fuller ones first */
function withSpare(widths: number[], needs: readonly ColumnNeed[], spare: number): number[] {
  const long = needs.map((n) => (n.natural > LONG ? n.natural : 0));
  const roomy = needs.map((n) => (n.natural > TINY ? n.natural : 0));
  const weights = sum(long) ? long : sum(roomy) ? roomy : needs.map((n) => n.natural);
  const extra = split(spare, weights);
  return widths.map((w, i) => w + (extra[i] ?? 0));
}

/** Widths from the content. Their sum is `room`, or more when even the least readable widths don't fit in it. */
export function autoWidths(needs: readonly ColumnNeed[], room: number): number[] {
  const natural = needs.map((n) => Math.ceil(n.natural));
  if (sum(natural) <= room) return withSpare(natural, needs, room - sum(natural));
  const least = needs.map((n) => Math.ceil(readableWidth(n)));
  if (sum(least) >= room) return least;
  // short columns keep their content's width; long ones share the rest by length, none under its least
  const widths = [...least];
  let open = needs.map((n, i) => i).filter((i) => (needs[i]?.natural ?? 0) > SHORT);
  let rest = room - sum(least.filter((_, i) => !open.includes(i)));
  for (;;) {
    const parts = split(rest, open.map((i) => natural[i] ?? 0));
    const small = open.filter((i, at) => (parts[at] ?? 0) < (least[i] ?? 0));
    if (!small.length) { open.forEach((i, at) => { widths[i] = parts[at] ?? 0; }); return widths; }
    rest -= sum(small.map((i) => least[i] ?? 0));
    open = open.filter((i) => !small.includes(i));
  }
}

/** Column `k` grows by `by` and the columns after it give that room, each by how much it can spare. */
export function dragWidths(from: readonly number[], least: readonly number[], k: number, by: number): number[] {
  const own = from[k] ?? 0;
  const spare = from.map((w, i) => (i > k ? Math.max(0, w - Math.min(w, least[i] ?? DRAG_MIN)) : 0));
  const change = Math.round(Math.max(Math.min(DRAG_MIN, own) - own, Math.min(by, sum(spare))));
  const weights = sum(spare) ? spare : from.map((w, i) => (i > k ? w : 0));
  const parts = split(change, weights);
  return from.map((w, i) => (i === k ? w + change : w - (parts[i] ?? 0)));
}

/** Widths set by hand, in a page that got wider or narrower: the roomy columns take the change, short ones stay as they are. */
export function refitWidths(widths: readonly number[], least: readonly number[], room: number): number[] {
  const change = room - sum(widths);
  const spare = widths.map((w, i) => Math.max(0, w - (least[i] ?? w)));
  if (change > 0) { const parts = split(change, sum(spare) ? spare : widths); return widths.map((w, i) => w + (parts[i] ?? 0)); }
  if (sum(spare) < -change) return split(room, widths);
  const parts = split(-change, spare);
  return widths.map((w, i) => w - (parts[i] ?? 0));
}
