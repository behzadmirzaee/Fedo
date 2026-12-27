// Where a dragged tab would land in the tab bar, and the marks that show it.
import type { DocumentHost } from './document-host.js';
import { t as tr } from './i18n.js';
import type { GroupId } from './ids.js';
import { inkOf } from './label-ink.js';
import { markedName } from './marked-text.js';
import { dirOfText } from './text-direction.js';
import type { Tab } from './types.js';
import { el, fa } from './ui.js';

const $ = (selector: string): HTMLElement | null => document.querySelector<HTMLElement>(selector);

/** a place among the tabs: before or after `node`, or the end when there is none */
export interface TabSlot { index: number; node?: HTMLElement; after?: boolean }

export interface TabPlaces {
  isVertical(): boolean;
  tabNodeOf(t: Tab): HTMLElement | null;
  /** where a dragged tab would land among the tabs of this window, for a point in window coordinates */
  dropSlot(x: number, y: number): TabSlot;
  markSlot(slot: TabSlot): void;
  clearDropMarks(): void;
  /** while dragging, the whole group the tab would join is tinted */
  markJoin(gid: GroupId | null | undefined): void;
  outsideStrip(e: PointerEvent): boolean;
  /** another window's tab is over this window, or not any more (null); true while it is over the tab bar */
  onDragHover(p: FedoDragPoint | null): boolean;
}

export function createTabPlaces(host: DocumentHost, isVertical: () => boolean): TabPlaces {
  const stripId = (): string => (isVertical() ? '#vtabs-list' : '#tabs');
  const tabNodeOf = (t: Tab): HTMLElement | null => $(`${stripId()} .tab[data-id="${t.id}"]`);

  function dropSlot(x: number, y: number): TabSlot {
    const tabs = host.tabs();
    const vertical = isVertical();
    const nodes = [...document.querySelectorAll<HTMLElement>(`${stripId()} .tab:not(.drop-ghost)`)];
    if (!nodes.length) return { index: tabs.length };
    const rtl = getComputedStyle($(stripId())).direction === 'rtl';
    for (const n of nodes) {
      const r = n.getBoundingClientRect();
      const before = vertical ? y < r.top + r.height / 2 : rtl ? x > r.left + r.width / 2 : x < r.left + r.width / 2;
      if (before) return { index: tabs.findIndex((t) => t.id === Number(n.dataset.id)), node: n, after: false };
    }
    const last = nodes[nodes.length - 1];
    return { index: tabs.findIndex((t) => t.id === Number(last.dataset.id)) + 1, node: last, after: true };
  }
  function clearDropMarks(): void {
    clearDropGhost();
    document.querySelectorAll('.tab.drag-over, .tab.drag-over-after, .tgroup.drag-over, .vgroup.drag-over').forEach((n) => n.classList.remove('drag-over', 'drag-over-after'));
  }
  function markSlot(slot: TabSlot): void {
    clearDropMarks();
    if (slot.node) slot.node.classList.add(slot.after ? 'drag-over-after' : 'drag-over');
  }
  function markJoin(gid: GroupId | null | undefined): void {
    document.querySelectorAll('.g-join').forEach((n) => n.classList.remove('g-join'));
    if (!gid) return;
    document.querySelectorAll(`[data-gid="${gid}"]`).forEach((n) => n.classList.add('g-join'));
    for (const t of host.tabs()) if (t.groupId === gid) tabNodeOf(t)?.classList.add('g-join');
  }
  /** the tab bar's area: leaving it (into the page, or out of the window) tears the tab off */
  function outsideStrip(e: PointerEvent): boolean {
    if (e.clientX < 0 || e.clientY < 0 || e.clientX > innerWidth || e.clientY > innerHeight) return true;
    if (isVertical()) {
      const r = $('#vtabs').getBoundingClientRect();
      return e.clientX < r.left - 8 || e.clientX > r.right + 8;
    }
    return e.clientY > $('#topbar').getBoundingClientRect().bottom + 6;
  }

  /** a tab from another window is over this tab bar: it shows up right where it would land (Chrome-style) */
  let dropGhost: HTMLElement | null = null;
  function clearDropGhost(): void { if (dropGhost) { dropGhost.remove(); dropGhost = null; } }
  function showDropGhost(slot: TabSlot, names: string[] | null | undefined): void {
    const box = $(stripId());
    if (!box) return;
    const label = ((names && names[0]) || tr('doc.untitled')) + (names && names.length > 1 ? ` +${fa(names.length - 1)}` : '');
    dropGhost ??= el('div', { class: 'tab active drop-ghost', 'aria-hidden': 'true' }, el('span', { class: 't-title' }, ''));
    const tt = dropGhost.querySelector<HTMLElement>('.t-title');
    tt.textContent = markedName(label); tt.dir = dirOfText(label) || 'auto'; tt.dataset.ink = inkOf(label) ?? '';
    const ref = slot.node ? (slot.after ? slot.node.nextSibling : slot.node) : null;
    if (dropGhost.parentNode !== box || dropGhost.nextSibling !== ref) box.insertBefore(dropGhost, ref);
  }
  function onDragHover(p: FedoDragPoint | null): boolean {
    let inStrip = false;
    if (p) {
      if (isVertical()) { const r = $('#vtabs').getBoundingClientRect(); inStrip = p.x >= r.left && p.x <= r.right && p.y >= r.top && p.y <= r.bottom; }
      else inStrip = p.y >= 0 && p.y <= $('#topbar').getBoundingClientRect().bottom;
    }
    document.body.classList.toggle('tab-drop', inStrip);
    if (p && inStrip) {
      const slot = dropSlot(p.x, p.y);
      document.querySelectorAll('.tab.drag-over, .tab.drag-over-after').forEach((n) => n.classList.remove('drag-over', 'drag-over-after'));
      showDropGhost(slot, p.names);
    } else clearDropMarks();
    return inStrip;
  }
  return { isVertical, tabNodeOf, dropSlot, markSlot, clearDropMarks, markJoin, outsideStrip, onDragHover };
}
