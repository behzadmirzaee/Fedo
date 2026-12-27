// A tab dragged onto the page: which half it would open in, beside the document that was open before.
import type { DocumentHost } from './document-host.js';
import { t as tr } from './i18n.js';
import type { SplitPair } from './split-state.js';
import { SPLIT_MIN, splitOn } from './split-view.js';
import type { SplitView } from './split-view.js';
import type { SplitDrop, SplitPlace, TabDrag } from './tab-drag.js';
import { ICON, el } from './ui.js';

const $ = (selector: string): HTMLElement | null => document.querySelector<HTMLElement>(selector);

function showSplitDrop(z: SplitPlace | null): void {
  let ov = $('#split-drop');
  if (!z) { if (ov) ov.remove(); return; }
  if (!ov) {
    ov = el('div', { id: 'split-drop' }, el('span', {}, el('span', { class: 'ic', html: ICON.split }), el('span', { class: 'sd-t' })));
    document.body.append(ov);
  }
  const r = z.rect, half = r.width / 2;
  Object.assign(ov.style, { top: r.top + 'px', height: r.height + 'px', width: half + 'px', left: (z.leftHalf ? r.left : r.left + half) + 'px' });
  ov.querySelector('.sd-t').textContent = z.leftHalf ? tr('split.dropLeft') : tr('split.dropRight');
}

export function createSplitDrop(host: DocumentHost, { tabById }: SplitPair, { openSplit }: SplitView): SplitDrop {
  function canSplitDrag(ds: TabDrag): boolean {
    if (!ds.list || ds.list.length !== 1 || host.tabs().length < 2 || splitOn()) return false;
    const keep = tabById(ds.prevId);
    return !!keep && keep !== ds.t;
  }
  function splitDropAt(e: PointerEvent, ds: TabDrag): SplitPlace | null {
    if (!canSplitDrag(ds)) return null;
    const r = $('#sheet').getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) return null;
    if (r.width < SPLIT_MIN) return null;
    const leftHalf = e.clientX < r.left + r.width / 2;
    return { keep: tabById(ds.prevId), side: leftHalf ? 'left' : 'right', rect: r, leftHalf };
  }
  return { canOpen: canSplitDrag, placeAt: splitDropAt, show: showSplitDrop, open: openSplit };
}
