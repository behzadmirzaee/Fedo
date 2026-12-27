// The line between the two documents of a split view: dragging it, and the button that scrolls them together.
import type { DocumentHost } from './document-host.js';
import { t as tr } from './i18n.js';
import { watchScrollSync } from './scroll-sync.js';
import type { SyncedDoc } from './scroll-sync.js';
import type { SplitPair } from './split-state.js';
import { SPLIT_MIN, SPLIT_MIN_H, splitOn } from './split-view.js';
import type { Tab } from './types.js';
import { el } from './ui.js';

const SYNC_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M8 4v16M8 4L4.8 7.2M8 4l3.2 3.2M16 20V4M16 20l-3.2-3.2M16 20l3.2-3.2"/></svg>';
/** a heading counts as «at the top» a little below the edge */
const SYNC_HEADING_GAP = 24;

const $ = (selector: string): HTMLElement | null => document.querySelector<HTMLElement>(selector);

interface DividerParts {
  applySplit: () => void;
  checkNarrow: () => void;
  /** the headings of a document with their distance from the top edge of its pane, those on the page only */
  headingTops: (t: Tab) => { text: string; top: number }[];
}

export interface SplitDivider {
  splitDivider(): HTMLElement;
  paintSync(): void;
  /** starts following the scrolling of the two sheets in `wrap` */
  watchSync(wrap: HTMLElement): void;
}

export function createSplitDivider(host: DocumentHost, { splitPair, sideTab }: SplitPair, { applySplit, checkNarrow, headingTops }: DividerParts): SplitDivider {
  let lineUpScroll: ((leader: HTMLElement) => void) | null = null;

  /** on the line between the two documents, because it belongs to both */
  function syncButton(): HTMLElement {
    const b = el('button', { id: 'split-sync', type: 'button', html: SYNC_ICON });
    // pressing the button must not start dragging the divider under it
    for (const type of ['pointerdown', 'dblclick']) b.addEventListener(type, (e) => { e.stopPropagation(); });
    b.addEventListener('click', () => {
      const split = splitPair();
      if (!split) return;
      split.sync = !split.sync;
      paintSync();
      const t = host.active();
      if (t) lineUpScroll?.(t.pane);
      host.saveSessionSoon();
    });
    return b;
  }
  function paintSync(): void {
    const b = $('#split-sync');
    const split = splitPair();
    const on = !!split?.sync;
    b.hidden = !split || split.b == null;
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', String(on));
    b.setAttribute('aria-label', tr('split.sync'));
    b.title = on ? tr('split.syncOff') : tr('split.sync');
  }
  function syncedDoc(t: Tab): SyncedDoc {
    return {
      scroller: t.pane,
      side: () => ({
        headings: headingTops(t).map(({ text, top }) => ({ text: text.trim(), top: top + t.pane.scrollTop - SYNC_HEADING_GAP })),
        max: t.pane.scrollHeight - t.pane.clientHeight,
      }),
    };
  }
  function syncedPair(): [SyncedDoc, SyncedDoc] | null {
    if (!splitPair()?.sync || !splitOn()) return null;
    const a = sideTab('a'), b = sideTab('b');
    return a && b ? [syncedDoc(a), syncedDoc(b)] : null;
  }

  /** the ratio for a pointer position, never leaving a sheet smaller than its least size */
  function ratioFinder(vert: boolean): (e: PointerEvent) => number {
    const r1 = $('#sheet').getBoundingClientRect(), r2 = $('#sheet2').getBoundingClientRect();
    const rightIsA = r1.left > r2.left;
    const L = Math.min(r1.left, r2.left), R = Math.max(r1.right, r2.right), T = Math.min(r1.top, r2.top), B = Math.max(r1.bottom, r2.bottom);
    const W = vert ? B - T : R - L;
    const lim = Math.min(0.5, (vert ? SPLIT_MIN_H : SPLIT_MIN) / W);
    return (e) => {
      const ratio = vert ? (e.clientY - T) / W : rightIsA ? (R - e.clientX) / W : (e.clientX - L) / W;
      return Math.min(1 - lim, Math.max(lim, ratio));
    };
  }
  function startResize(dv: HTMLElement, e: PointerEvent): void {
    const split = splitPair();
    if (e.button !== 0 || !split) return;
    e.preventDefault();
    dv.setPointerCapture(e.pointerId);
    dv.classList.add('drag');
    document.body.classList.add('split-resizing');
    const ratioAt = ratioFinder(!!split.vert);
    const move = (ev: PointerEvent): void => {
      const ratio = ratioAt(ev);
      splitPair().ratio = ratio;
      $('#sheet').style.flex = `${ratio} 1 0`;
      $('#sheet2').style.flex = `${1 - ratio} 1 0`;
    };
    const up = (): void => {
      dv.removeEventListener('pointermove', move); dv.removeEventListener('pointerup', up); dv.removeEventListener('pointercancel', up);
      dv.classList.remove('drag');
      document.body.classList.remove('split-resizing');
      checkNarrow();
      host.saveSessionSoon();
    };
    dv.addEventListener('pointermove', move); dv.addEventListener('pointerup', up); dv.addEventListener('pointercancel', up);
  }
  function halve(): void {
    const split = splitPair();
    if (!split) return;
    split.ratio = 0.5;
    applySplit(); checkNarrow(); host.saveSessionSoon();
  }
  function splitDivider(): HTMLElement {
    const dv = el('div', { id: 'split-dv', hidden: true },
      el('i', { role: 'separator', 'aria-orientation': 'vertical', 'aria-label': tr('split.dividerLabel'), title: tr('split.dividerTip') }), syncButton());
    dv.addEventListener('pointerdown', (e) => { startResize(dv, e); });
    dv.addEventListener('dblclick', halve);
    return dv;
  }
  return { splitDivider, paintSync, watchSync: (wrap) => { lineUpScroll = watchScrollSync(wrap, syncedPair); } };
}
