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

const DROP_MARKS = ['drag-over', 'drag-over-after', 'drop-before', 'drop-after'] as const;

/** a place among the tabs: before or after `node` (a tab or the name of a group), or the end when there is none */
export interface TabSlot { index: number; node?: HTMLElement; after?: boolean }

/** one thing in the bar that a tab can land beside */
interface BarItem {
  /** its edges along the bar, in reading direction */
  start: number;
  end: number;
  first: HTMLElement;
  last: HTMLElement;
  /** where a tab before it, and one after it, goes among all the tabs */
  before: number;
  after: number;
  group: string | null;
  isName: boolean;
}

export interface TabPlaces {
  isVertical(): boolean;
  tabNodeOf(t: Tab): HTMLElement | null;
  /** where a dragged tab would land among the tabs of this window, for a point in window coordinates; `besideGroups`: never inside a group */
  dropSlot(x: number, y: number, besideGroups?: boolean): TabSlot;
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

  /** the tabs and group names of the bar in order; a folded group is there by its name alone */
  function barItems(strip: HTMLElement, besideGroups: boolean): BarItem[] {
    const tabs = host.tabs(), vertical = isVertical();
    const rtl = getComputedStyle(strip).direction === 'rtl';
    const edges = (node: HTMLElement): [number, number] => {
      const r = node.getBoundingClientRect();
      return vertical ? [r.top, r.bottom] : rtl ? [-r.right, -r.left] : [r.left, r.right];
    };
    const items: BarItem[] = [];
    for (const node of strip.querySelectorAll<HTMLElement>('.tab:not(.drop-ghost), .tgroup, .vgroup')) {
      const [start, end] = edges(node);
      const last = items.at(-1);
      const { gid } = node.dataset;
      if (gid) {
        const first = tabs.findIndex((t) => t.groupId === gid), size = tabs.filter((t) => t.groupId === gid).length;
        const folded = node.classList.contains('collapsed');
        items.push({ start, end, first: node, last: node, before: first, after: folded ? first + size : first, group: gid, isName: true });
        continue;
      }
      const index = tabs.findIndex((t) => t.id === Number(node.dataset.id));
      const group = tabs[index]?.groupId ?? null;
      if (besideGroups && group && last?.group === group) Object.assign(last, { end, last: node, after: index + 1 });
      else items.push({ start, end, first: node, last: node, before: index, after: index + 1, group, isName: false });
    }
    return items;
  }
  function dropSlot(x: number, y: number, besideGroups = false): TabSlot {
    const strip = $(stripId());
    const items = barItems(strip, besideGroups);
    const at = isVertical() ? y : getComputedStyle(strip).direction === 'rtl' ? -x : x;
    const following = items.findIndex((item) => at < (item.start + item.end) / 2);
    const next = items[following], previous = items.at(following < 0 ? -1 : following - 1);
    if (!previous) return { index: host.tabs().length };
    const after: TabSlot = { index: previous.after, node: previous.last, after: true };
    if (!next) return after;
    // over the last tab of a group it joins that group, so its place is there and not beside what comes next
    const joinsPrevious = following > 0 && !!previous.group && !previous.isName && at <= previous.end && next.group !== previous.group;
    return joinsPrevious && !besideGroups ? after : { index: next.before, node: next.first, after: false };
  }
  function clearDropMarks(): void {
    clearDropGhost();
    document.querySelectorAll(`.${DROP_MARKS.join(', .')}`).forEach((n) => n.classList.remove(...DROP_MARKS));
  }
  function markSlot(slot: TabSlot): void {
    clearDropMarks();
    if (!slot.node) return;
    // on the name of a group `drag-over` means joining it
    if (slot.node.dataset.gid) slot.node.classList.add(slot.after ? 'drop-after' : 'drop-before');
    else slot.node.classList.add(slot.after ? 'drag-over-after' : 'drag-over');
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
      const slot = dropSlot(p.x, p.y, true);
      document.querySelectorAll(`.${DROP_MARKS.join(', .')}`).forEach((n) => n.classList.remove(...DROP_MARKS));
      showDropGhost(slot, p.names);
    } else clearDropMarks();
    return inStrip;
  }
  return { isVertical, tabNodeOf, dropSlot, markSlot, clearDropMarks, markJoin, outsideStrip, onDragHover };
}
