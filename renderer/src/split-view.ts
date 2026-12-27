// Split view: two documents side by side. Opening and ending the pair, and putting each document in its sheet.
import type { DocumentHost } from './document-host.js';
import { t as tr } from './i18n.js';
import type { TabId } from './ids.js';
import { markedName } from './marked-text.js';
import { applyPendingScroll, keepSplitScroll, restoreSplitScroll } from './pane-scroll.js';
import type { SplitPair, SplitSide } from './split-state.js';
import { tabTitle } from './tab-name.js';
import { dirOfText } from './text-direction.js';
import { toast, undoAction } from './toast.js';
import type { SplitState, Tab } from './types.js';
import { ICON } from './ui.js';

const $ = (selector: string): HTMLElement | null => document.querySelector<HTMLElement>(selector);
/** the least width of a sheet, and its least height when one is above the other */
export const SPLIT_MIN = 360, SPLIT_MIN_H = 240;

export const splitOn = (): boolean => document.body.classList.contains('split-on');
export const noRoom = (): void => { toast(tr('split.noRoom'), 'info'); };
const isVert = (split: SplitState | null): boolean => !!split?.vert;
const ratioOf = (split: SplitState | null): number => (split && split.b != null ? split.ratio : 0.5);

/** drawn whenever the pair or its place on the page changes */
interface SplitPaint {
  paintPicker: () => void;
  paintMiniBars: () => void;
  paintSync: () => void;
  placeFindCard: () => void;
  checkNarrow: () => void;
}

export interface SplitView {
  roomForTwo(): boolean;
  /** open b beside a; side: where b goes ('left' by default, so the current document stays on the right) */
  openSplit(a: Tab, b: Tab, side?: 'left' | 'right'): void;
  /** the second side asks which document to open */
  pickSplit(): void;
  /** `keepId`: the document that stays in front, the active one by default */
  endSplit(keepId?: TabId): void;
  toggleSplit(): void;
  swapSides(): void;
  /** «بستن این طرف»: the document stays open as a normal tab; the other side fills the window */
  hideSide(t: Tab): void;
  /** the document shown on one side of the pair changes; the other side stays */
  switchSide(side: SplitSide, t: Tab): void;
  setSplitVert(v: boolean): void;
  /** put each document in its sheet; idempotent, called whenever the active tab, the pair or the room changes */
  applySplit(): void;
  updateSplitBits(): void;
}

export function createSplitView(host: DocumentHost, pair: SplitPair, paint: SplitPaint): SplitView {
  const { splitPair, setPair, tabById, sideTab, inSplit, pairActive } = pair;

  /** the size the two sheets can share */
  function splitRoom(): number {
    const wrap = $('#split-wrap');
    if (!wrap) return 0;
    return (isVert(splitPair()) ? wrap.clientHeight : wrap.clientWidth) - 20;
  }
  const roomForTwo = (): boolean => splitRoom() >= (isVert(splitPair()) ? SPLIT_MIN_H : SPLIT_MIN) * 2;

  function openSplit(a: Tab, b: Tab, side: 'left' | 'right' = 'left'): void {
    if (!a || !b || a === b) return;
    if (!roomForTwo()) { noRoom(); return; }
    const shape = { ratio: ratioOf(splitPair()), vert: isVert(splitPair()) };
    setPair(side === 'right' ? { a: b.id, b: a.id, ...shape } : { a: a.id, b: b.id, ...shape });
    host.renderTabs();
    host.activateTab(b.id);
    host.saveSessionSoon();
  }
  function pickSplit(): void {
    const a = host.active();
    if (!a) return;
    if (!roomForTwo()) { noRoom(); return; }
    setPair({ a: a.id, b: null, ratio: ratioOf(splitPair()), vert: isVert(splitPair()) });
    applySplit();
    $('#split-pick button')?.focus();
  }
  function endSplit(keepId: TabId | undefined = host.active()?.id): void {
    if (!splitPair()) return;
    setPair(null);
    host.renderTabs();
    if (tabById(keepId)) host.activateTab(keepId); else applySplit();
    host.saveSessionSoon();
  }
  function toggleSplit(): void { if (pairActive()) endSplit(); else pickSplit(); }
  function swapSides(): void {
    const split = splitPair();
    if (!split || split.b == null) return;
    setPair({ ...split, a: split.b, b: split.a, ratio: 1 - split.ratio });
    host.renderTabs();
    applySplit();
    host.saveSessionSoon();
  }
  function hideSide(t: Tab): void {
    if (!inSplit(t)) return;
    const prev = { ...splitPair() };
    const other = t.id === prev.a ? prev.b : prev.a;
    setPair(null);
    host.renderTabs();
    host.activateTab(other);
    host.saveSessionSoon();
    toast(tr('split.closedSideToast', { name: tabTitle(t) }), 'neutral', { sub: tr('split.closedSideHint'), icon: ICON.split, actions: [undoAction(() => {
      if (!tabById(prev.a) || !tabById(prev.b)) return;
      if (!roomForTwo()) { noRoom(); return; }
      setPair(prev); host.renderTabs(); host.activateTab(t.id); host.saveSessionSoon();
    })] });
  }
  function switchSide(side: SplitSide, t: Tab): void {
    const split = splitPair();
    if (!split || split[side] === t.id) return;
    if (inSplit(t)) swapSides();
    else setPair({ ...split, [side]: t.id });
    host.renderTabs();
    host.activateTab(t.id);
    host.saveSessionSoon();
  }
  function setSplitVert(v: boolean): void {
    const split = splitPair();
    if (!split) return;
    const prev = split.vert;
    split.vert = v;
    if (!roomForTwo()) { split.vert = prev; noRoom(); return; }
    applySplit();
    requestAnimationFrame(paint.checkNarrow);
    host.saveSessionSoon();
  }

  /** forgets a pair whose documents are gone, or whose second side was still open when its first was left */
  function dropLostPair(): void {
    const split = splitPair();
    if (!split) return;
    const lostB = split.b == null ? !pairActive() : !sideTab('b');
    if (!sideTab('a') || lostB) setPair(null);
  }
  function movePanes(secondPane: Tab | null, shown: (t: Tab) => boolean, showSheets: () => void): void {
    const ed = $('#editors'), ed2 = $('#editors2');
    const sheetOf = (t: Tab): HTMLElement => (t === secondPane ? ed2 : ed);
    // moving a pane resets its scroll, and a hidden pane can be neither read nor scrolled (#86)
    for (const t of host.tabs()) if (t.pane.parentNode !== sheetOf(t)) keepSplitScroll(t);
    showSheets();
    for (const t of host.tabs()) {
      const want = sheetOf(t);
      if (t.pane.parentNode !== want) want.append(t.pane);
      t.pane.classList.toggle('shown', shown(t));
    }
  }
  function applySplit(): void {
    const sheet = $('#sheet'), sheet2 = $('#sheet2');
    if (!sheet2) return;
    dropLostPair();
    const split = splitPair();
    const show = pairActive() && roomForTwo();
    const A = show ? sideTab('a') : null, B = show ? sideTab('b') ?? null : null;
    const was = splitOn();
    document.body.classList.toggle('split-on', show);
    document.body.classList.toggle('split-vert', show && isVert(split));
    movePanes(B, (t) => t === A || t === B, () => {
      sheet2.hidden = !show; $('#split-dv').hidden = !show;
      paint.paintSync();
    });
    const picking = show && !B;
    $('#split-pick').hidden = !picking;
    $('#editors2').hidden = picking;
    for (const t of host.tabs()) { restoreSplitScroll(t); applyPendingScroll(t); }
    if (picking) paint.paintPicker();
    const actSheet = B && host.active() === B ? sheet2 : sheet;
    sheet.classList.toggle('split-act', show && actSheet === sheet);
    sheet2.classList.toggle('split-act', show && actSheet === sheet2);
    // the full status bar belongs to the side being worked on; the find card stays with its own document
    const sb = $('#statusbar');
    if (sb.parentNode !== actSheet) actSheet.append(sb);
    paint.placeFindCard();
    sheet.style.flex = show ? `${split.ratio} 1 0` : '';
    sheet2.style.flex = show ? `${1 - split.ratio} 1 0` : '';
    updateSplitBits();
    paint.paintMiniBars();
    if (was !== show) requestAnimationFrame(paint.checkNarrow);
  }
  function updateSplitBits(): void {
    const pairOn = pairActive();
    const btn = $('#btn-split');
    if (btn) {
      btn.classList.toggle('on', pairOn);
      btn.setAttribute('aria-pressed', String(pairOn));
      btn.title = pairOn ? tr('split.singleDoc') : tr('toolbar.split');
    }
    for (const n of document.querySelectorAll('.tab-pair')) n.classList.toggle('on', pairOn);
    for (const h of document.querySelectorAll<HTMLElement>('.split-head')) {
      const t = splitOn() ? sideTab(h.dataset.side === 'a' ? 'a' : 'b') : null;
      h.hidden = !t;
      if (t) { const n = h.querySelector<HTMLElement>('.sh-t'); n.textContent = markedName(tabTitle(t)); n.dir = dirOfText(tabTitle(t)) ?? 'auto'; }
    }
  }
  return { roomForTwo, openSplit, pickSplit, endSplit, toggleSplit, swapSides, hideSide, switchSide, setSplitVert, applySplit, updateSplitBits };
}
