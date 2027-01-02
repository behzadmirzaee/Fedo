// The headings of a document as the outline shows them: a title, main headings, and the subheadings that hang off each.

export interface Heading {
  level: number;
  text: string;
  /** its place in the document, and what stands for it on the page */
  pos?: number;
  dom?: Node | null;
  /** its line in source mode, counted from 0 */
  line?: number;
}
export interface OutlineItem extends Heading {
  kind: 'title' | 'main' | 'sub';
  /** the main heading it belongs to; -1 for the others */
  parent: number;
  /** how far below that heading it is, 0 to 4 */
  depth: number;
}
const DEEPEST = 4;

/** A single H1 at the top is the document's title; the shallowest level after it is the main level, and anything deeper belongs to the main heading above it. */
export function outlineModel(headings: readonly Heading[]): OutlineItem[] {
  const hasOneH1 = headings.filter((h) => h.level === 1).length === 1;
  const title = headings.length > 1 && headings[0]?.level === 1 && hasOneH1 ? 0 : -1;
  const levels = headings.flatMap((h, i) => (i === title ? [] : [h.level]));
  const main = levels.length ? Math.min(...levels) : 1;
  let lastMain = -1;
  return headings.map((h, i) => {
    if (i === title) return { ...h, kind: 'title', parent: -1, depth: 0 };
    if (h.level <= main || lastMain < 0) { lastMain = i; return { ...h, kind: 'main', parent: -1, depth: 0 }; }
    return { ...h, kind: 'sub', parent: lastMain, depth: Math.min(DEEPEST, h.level - (headings[lastMain]?.level ?? 0)) };
  });
}
