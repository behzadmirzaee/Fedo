// Where a document's page is scrolled to, kept while its pane is hidden or moves to the other sheet.
import type { Tab } from './types.js';

export const paneVisible = (t: Tab): boolean => t.pane.getClientRects().length > 0;

/** a value not yet put back is never replaced: a pane that was just moved reads 0 */
export function keepSplitScroll(t: Tab): void {
  if (t.splitScroll == null && paneVisible(t)) t.splitScroll = t.pane.scrollTop;
}

export function restoreSplitScroll(t: Tab): void {
  if (t.splitScroll == null || !paneVisible(t)) return;
  const y = t.splitScroll;
  t.splitScroll = undefined;
  t.pane.scrollTop = y;
  if (t.pane.scrollTop !== y) requestAnimationFrame(() => { t.pane.scrollTop = y; });
}

/** `pendingScroll` stays set until the page is really there: what reads the scroll meanwhile would get 0 (#196) */
export function applyPendingScroll(t: Tab): void {
  if (t.pendingScroll == null || !paneVisible(t)) return;
  requestAnimationFrame(() => requestAnimationFrame(() => {
    if (t.pendingScroll == null || !paneVisible(t)) return;
    t.pane.scrollTop = t.pendingScroll;
    t.pendingScroll = undefined;
  }));
}
