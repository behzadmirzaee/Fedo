// The headings of an open document, in either mode, and where they are on the page.
import { headingsFromView, sourceHeadings } from './editor.js';
import type { Heading } from './outline-model.js';
import type { Tab } from './types.js';

export function docHeadings(t: Tab): Heading[] {
  if (t.mode === 'source') return t.cm ? sourceHeadings(t.cm.state.doc.toString()) : [];
  return t.crepe ? headingsFromView(t.crepe) : [];
}

/** the heading's distance from the top edge of the pane (px); null when it can't be measured */
export function headingTop(t: Tab, h: Heading): number | null {
  const { top } = t.pane.getBoundingClientRect(); // the page scrolls in both modes (the source editor grows to its full height)
  if (t.mode === 'source') {
    if (!t.cm || h.line == null || h.line >= t.cm.state.doc.lines) return null;
    return t.cm.lineBlockAt(t.cm.state.doc.line(h.line + 1).from).top + t.cm.documentTop - top;
  }
  if (!(h.dom instanceof Element) || !h.dom.isConnected) return null;
  return h.dom.getBoundingClientRect().top - top;
}

/** the headings that are on the page, with their distance from the top edge of the pane */
export const headingTops = (t: Tab): { text: string; top: number }[] => docHeadings(t).flatMap((h) => {
  const top = headingTop(t, h);
  return top === null ? [] : [{ text: h.text, top }];
});
