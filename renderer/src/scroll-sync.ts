// Synced scrolling of the two documents in a split view.
import { mapScroll } from './scroll-map.js';
import type { ScrollSide } from './scroll-map.js';

export interface SyncedDoc {
  scroller: HTMLElement;
  side: () => ScrollSide;
}

/**
 * `pairOf` gives the two documents while syncing is on, otherwise null.
 * Returns a function that lines the second one up with the first right away.
 */
export function watchScrollSync(root: HTMLElement, pairOf: () => [SyncedDoc, SyncedDoc] | null): (leader: HTMLElement) => void {
  let frame = 0;
  // the position this module gave a document: the scroll event it causes must not steer the first one back
  const given = new WeakMap<HTMLElement, number>();

  const follow = (leader: HTMLElement): void => {
    const pair = pairOf();
    if (!pair) return;
    const [lead, other] = pair[0].scroller === leader ? pair : [pair[1], pair[0]];
    if (lead.scroller !== leader) return;
    other.scroller.scrollTop = mapScroll(leader.scrollTop, lead.side(), other.side());
    given.set(other.scroller, other.scroller.scrollTop);
  };

  root.addEventListener('scroll', (e) => {
    const box = e.target;
    if (!(box instanceof HTMLElement)) return;
    const own = given.get(box);
    given.delete(box);
    if (own !== undefined && Math.abs(own - box.scrollTop) < 1) return;
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => { follow(box); });
  }, { capture: true, passive: true });
  return follow;
}
