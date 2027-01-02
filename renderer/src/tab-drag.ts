// Dragging tabs and groups: reorder in the bar, tear off into a window, drop onto another window or beside the open document.
import type { DocumentHost } from './document-host.js';
import { GroupId } from './ids.js';
import type { TabId } from './ids.js';
import { tabTitle } from './tab-name.js';
import type { TabPlaces, TabSlot } from './tab-places.js';
import type { Tab } from './types.js';

const api = window.api;

/** the half of the page a dragged tab would open in, beside `keep` */
export interface SplitPlace { keep: Tab; side: 'left' | 'right'; rect: DOMRect; leftHalf: boolean }

interface DragStart {
  /** the tab that was active before the press */
  prevId: TabId | null;
  /** a press that turns out to be a plain click ends the selection */
  collapse: boolean;
}

/** a tab being pressed or dragged */
export interface TabDrag extends DragStart {
  t: Tab;
  node: HTMLElement;
  x0: number;
  y0: number;
  pointerId: number;
  /** the pointer has moved far enough to be a drag */
  started: boolean;
  /** `window`: a window follows the pointer */
  mode: 'reorder' | 'tearing' | 'window';
  /** the tabs that move: the pressed one, or all the selected ones */
  list?: Tab[];
  split?: SplitPlace | null;
  offStrip?: boolean;
  /** a group is dragged by its name: `node` is the name, and its tabs stay its own */
  isGroup?: boolean;
  /** the group name under the pointer */
  chip?: HTMLElement | null;
  /** the group it will end up in; undefined: groups stay as they are */
  join?: GroupId | null;
}

/** opening a dragged tab beside the open document */
export interface SplitDrop {
  canOpen: (ds: TabDrag) => boolean;
  placeAt: (e: PointerEvent, ds: TabDrag) => SplitPlace | null;
  show: (place: SplitPlace | null) => void;
  open: (keep: Tab, t: Tab, side: SplitPlace['side']) => void;
}

interface DragParts {
  places: TabPlaces;
  /** the selected tabs when this is one of them, else this one alone */
  selectedWith: (t: Tab) => Tab[];
  clearTabSel: () => void;
  forgetTabSel: () => void;
  /** a tab as another window takes it over */
  tabPayload: (t: Tab) => unknown;
  split: SplitDrop;
}

export interface TabDragging {
  startTabDrag(e: PointerEvent, t: Tab, node: HTMLElement, start: DragStart): void;
  /** the whole group moves; it only changes its place in the bar */
  startGroupDrag(e: PointerEvent, members: Tab[], chip: HTMLElement): void;
  /** a window is following the pointer: this one, or one torn off from here */
  setWindowDrag(on: boolean): void;
}

const groupOf = (chip: HTMLElement): GroupId => GroupId.parse(chip.dataset.gid);

export function createTabDrag(host: DocumentHost, { places, selectedWith, clearTabSel, forgetTabSel, tabPayload, split }: DragParts): TabDragging {
  const { tabNodeOf, dropSlot, markSlot, clearDropMarks, markJoin, outsideStrip } = places;
  const tabOfNode = (node: HTMLElement): Tab | undefined => host.tabs().find((x) => x.id === Number(node.dataset.id));
  let dragState: TabDrag | null = null;

  function startTabDrag(e: PointerEvent, t: Tab, node: HTMLElement, start: DragStart): void {
    dragState = { t, node, x0: e.clientX, y0: e.clientY, started: false, mode: 'reorder', pointerId: e.pointerId, ...start };
  }
  function startGroupDrag(e: PointerEvent, members: Tab[], chip: HTMLElement): void {
    const [t] = members;
    if (!t) return;
    dragState = { t, node: chip, x0: e.clientX, y0: e.clientY, started: false, mode: 'reorder', pointerId: e.pointerId, prevId: null, collapse: false, list: members, isGroup: true };
  }
  async function tearOff(e: PointerEvent, ds: TabDrag): Promise<void> {
    ds.mode = 'window';
    clearDropMarks();
    const list = ds.list || [ds.t];
    if (host.tabs().length > list.length) {
      // the tab (or the selected tabs) become their own window right away, and that window follows the pointer
      const vertical = places.isVertical();
      windowDrag = true;
      forgetTabSel();
      await api.dragDetach(list.map(tabPayload), { x: e.screenX, y: e.screenY, vertical });
      for (const t of list) await host.closeTab(t, { moved: true });
    } else {
      // the only tab: the whole window moves with it
      windowDrag = true;
      api.dragSelf({ x: e.clientX, y: e.clientY, names: host.tabs().map((x) => tabTitle(x)) });
    }
  }
  // A window is following the pointer (this one, or one torn off from here). Whichever window gets the
  // pointer events reports where the button went up; the main process moves the window in between.
  let windowDrag = false;
  function windowDragEvent(e: PointerEvent): void {
    if (!windowDrag || (dragState && dragState.started)) return;
    if (e.type === 'pointermove' && e.buttons) { api.dragMove(e.screenX, e.screenY); return; }
    windowDrag = false;
    api.dragEnd(e.screenX, e.screenY);
  }
  function beginMoving(ds: TabDrag): void {
    ds.started = true;
    // the pointer stays with this window even outside it, so a torn-off window can follow it
    try { document.querySelector('#app').setPointerCapture(ds.pointerId); } catch {}
    if (!ds.isGroup) {
      ds.node = tabNodeOf(ds.t) || ds.node;
      // dragging one of the selected tabs moves all of them
      ds.list = selectedWith(ds.t);
    }
    for (const x of ds.list) tabNodeOf(x)?.classList.add('dragging');
    ds.node.classList.add('dragging');
    document.body.classList.add('tab-dragging');
  }
  function moveTabDrag(e: PointerEvent): void {
    const ds = dragState;
    if (!ds || e.pointerId !== ds.pointerId) return;
    if (!ds.started) {
      if (Math.hypot(e.clientX - ds.x0, e.clientY - ds.y0) < 6) return;
      beginMoving(ds);
    }
    if (ds.mode === 'window') { api.dragMove(e.screenX, e.screenY); return; }
    if (ds.mode === 'tearing') return;
    if (ds.isGroup) { moveGroup(e, ds); return; }
    ds.split = split.placeAt(e, ds);
    split.show(ds.split);
    ds.offStrip = false;
    if (ds.split) { clearDropMarks(); markJoin(null); return; }
    if (outsideStrip(e)) {
      // a tab that could open beside the current document tears off only once it leaves the window
      const inWin = e.clientX >= 0 && e.clientY >= 0 && e.clientX <= innerWidth && e.clientY <= innerHeight;
      if (split.canOpen(ds) && inWin) { ds.offStrip = true; clearDropMarks(); markJoin(null); return; }
      ds.mode = 'tearing'; void tearOff(e, ds); return;
    }
    const under = document.elementFromPoint(e.clientX, e.clientY);
    const chip = under?.closest<HTMLElement>('.tgroup, .vgroup');
    if (chip) { clearDropMarks(); chip.classList.add('drag-over'); ds.chip = chip; markJoin(groupOf(chip)); return; }
    ds.chip = null;
    const slot = dropSlot(e.clientX, e.clientY);
    markSlot(slot);
    // the group it will end up in: the group of the tab under the pointer, anywhere on that tab;
    // over one of the moving tabs, groups stay as they are; between tabs, the tab it lands before decides
    const overNode = under?.closest<HTMLElement>('.tab');
    const over = overNode ? tabOfNode(overNode) : null;
    if (over && ds.list.includes(over)) ds.join = undefined;
    else if (over) ds.join = over.groupId || null;
    else {
      const anchor = slot.node && !slot.after ? tabOfNode(slot.node) : null;
      ds.join = anchor && !ds.list.includes(anchor) ? anchor.groupId || null : null;
    }
    markJoin(ds.join);
  }
  function moveGroup(e: PointerEvent, ds: TabDrag): void {
    ds.offStrip = outsideStrip(e);
    if (ds.offStrip) clearDropMarks(); else markSlot(dropSlot(e.clientX, e.clientY, true));
  }
  /** the click that ends a drag would fold or open the group */
  function skipNextClick(): void {
    const skip = (e: Event): void => { e.stopPropagation(); };
    window.addEventListener('click', skip, { capture: true, once: true });
    setTimeout(() => { window.removeEventListener('click', skip, true); }, 0);
  }
  function endTabDrag(e: PointerEvent): void {
    const ds = dragState;
    if (!ds || e.pointerId !== ds.pointerId) return;
    dragState = null;
    try { document.querySelector('#app').releasePointerCapture(e.pointerId); } catch {}
    document.body.classList.remove('tab-dragging');
    ds.node.classList.remove('dragging');
    document.querySelectorAll('.tab.dragging').forEach((n) => n.classList.remove('dragging'));
    clearDropMarks();
    markJoin(null);
    split.show(null);
    if (!ds.started) { if (ds.collapse) clearTabSel(); return; }
    if (ds.isGroup) skipNextClick();
    if (ds.split && ds.mode === 'reorder') { split.open(ds.split.keep, ds.t, ds.split.side); return; }
    if (ds.offStrip && ds.mode === 'reorder') return;
    if (ds.mode === 'window' || ds.mode === 'tearing') {
      // the pointer went to the torn-off window: that window reports the end of the drag
      if (e.type !== 'pointerup') return;
      windowDrag = false;
      api.dragEnd(e.screenX, e.screenY);
      return;
    }
    dropInBar(e, ds);
  }
  function dropInBar(e: PointerEvent, ds: TabDrag): void {
    const list = ds.list || [ds.t];
    if (ds.chip) for (const x of list) x.groupId = groupOf(ds.chip);
    else {
      host.orderTabs(orderWith(list, dropSlot(e.clientX, e.clientY, ds.isGroup)));
      if (ds.join !== undefined) for (const x of list) x.groupId = ds.join;
    }
    host.normalizeGroups();
    host.renderTabs();
    host.saveSession();
  }
  /** all the tabs, with these ones moved to that place */
  function orderWith(list: Tab[], { index }: TabSlot): Tab[] {
    const tabs = host.tabs();
    const isMoving = (t: Tab): boolean => list.includes(t);
    return [...tabs.slice(0, index).filter((t) => !isMoving(t)), ...list, ...tabs.slice(index).filter((t) => !isMoving(t))];
  }

  window.addEventListener('pointermove', windowDragEvent, true);
  window.addEventListener('pointerup', windowDragEvent, true);
  window.addEventListener('pointermove', moveTabDrag);
  window.addEventListener('pointerup', endTabDrag);
  window.addEventListener('pointercancel', endTabDrag);
  // when the torn-off window takes the pointer over, this window just tidies up
  document.addEventListener('lostpointercapture', (e) => { if (dragState && dragState.started && dragState.mode !== 'reorder') endTabDrag(e); }, true);

  return { startTabDrag, startGroupDrag, setWindowDrag: (on) => { windowDrag = on; } };
}
