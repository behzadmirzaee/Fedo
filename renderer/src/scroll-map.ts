// Where the other document of a split view should scroll to. Pure numbers and heading names, no DOM.

/** one document's headings, with their scroll positions, and how far it can scroll */
export interface ScrollSide {
  headings: readonly { text: string; top: number }[];
  max: number;
}
type Pair = [from: number, to: number];

/** headings with the same name, matched in order; a repeated name matches its own turn */
function matching(from: ScrollSide, to: ScrollSide): Pair[] {
  const pairs: Pair[] = [];
  let next = 0;
  for (const h of from.headings) {
    const i = to.headings.findIndex((other, at) => at >= next && other.text === h.text);
    const other = to.headings[i];
    if (!other) continue;
    next = i + 1;
    if (h.top > 0 && other.top > 0 && h.top < from.max && other.top < to.max) pairs.push([h.top, other.top]);
  }
  return pairs;
}

/** The matching position in the other document: sections with the same name line up, the rest moves in proportion. */
export function mapScroll(y: number, from: ScrollSide, to: ScrollSide): number {
  const stops: Pair[] = [[0, 0], ...matching(from, to), [from.max, to.max]];
  const end = Math.max(1, stops.findIndex(([at]) => at >= y));
  const [y0, z0] = stops[end - 1] ?? [0, 0];
  const [y1, z1] = stops[end] ?? [from.max, to.max];
  const share = y1 > y0 ? Math.min(1, Math.max(0, (y - y0) / (y1 - y0))) : 0;
  return z0 + (z1 - z0) * share;
}
