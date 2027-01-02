// The outline follows the reading position (like an "On this page" list): the heading of the section in view is marked
// on the rail, and only the subheadings of that section are open (unless "keep all subheadings open" is on).
import { OUTLINE_MAX_LINES, OUTLINE_NUM_FORMATS } from './default-settings.js';
import { docHeadings, headingTop } from './document-headings.js';
import type { DocumentHost } from './document-host.js';
import { closestFrom } from './dom.js';
import { jumpTo } from './editor.js';
import { headingLetter, headingNumbers } from './heading-nav.js';
import { langDir, t as tr } from './i18n.js';
import { isolatePhrases } from './ltr-isolate.js';
import { outlineModel } from './outline-model.js';
import type { OutlineItem } from './outline-model.js';
import { dirOfText } from './text-direction.js';
import type { Tab } from './types.js';
import { el, fa, showMenu } from './ui.js';

const $ = (selector: string): HTMLElement | null => document.querySelector<HTMLElement>(selector);
/** a pause in typing before the list is drawn again (ms) */
const REDRAW_MS = 350;
/** the chosen heading stays marked while the page is on its way to it (ms) */
const CHOSEN_MS = 1500;
/** the room left above a heading the page goes to (px) */
export const HEADING_ROOM = 24;
/** the heading above this line of the pane is the one being read */
export const readingLine = ({ pane }: Tab): number => Math.min(80, pane.clientHeight * 0.25);

type OutlineNumFormat = (typeof OUTLINE_NUM_FORMATS)[number];
/** 2.1, with each part in the interface's own digits */
const headingKeyLabel = (parts: readonly number[]): string => parts.map((n) => fa(n)).join('.');

interface OutlineState {
  tab: Tab | null;
  items: OutlineItem[];
  rows: HTMLElement[];
  active: number;
  /** until then a chosen heading stays marked */
  lock: number;
  raf: number;
  redraw: number;
  rail?: HTMLElement | null;
  fill?: HTMLElement;
  mark?: HTMLElement;
  ro?: ResizeObserver;
  fresh?: boolean;
  /** how far through the section the reading line is, 0 to 1 */
  frac?: number;
  hoverRow?: HTMLElement | null;
  /** some rows wait until the pointer leaves the list */
  pending?: boolean;
  watched?: boolean;
  keepT?: number;
}

export interface Outline {
  render(): void;
  /** the same, once typing pauses */
  schedule(): void;
  /** the window got another size */
  update(): void;
  /** scroll events don't bubble: for one listener on the document that catches them on the way down */
  onScroll(e: Event): void;
  onScrollEnd(e: Event): void;
  openOptions(button: HTMLElement): void;
  /** the heading chosen a moment ago, while the page is on its way to it; `count` is how many the document has now */
  chosenIn(t: Tab, count: number): number | null;
  /** marks a heading the page was sent to from elsewhere */
  choose(t: Tab, count: number, index: number): void;
}

/** @param shown whether the outline is on the page */
export function createOutline(host: Pick<DocumentHost, 'settings' | 'update' | 'active' | 'tabAlign'>, shown: () => boolean): Outline {
  const outline: OutlineState = { tab: null, items: [], rows: [], active: -1, lock: 0, raf: 0, redraw: 0 };

  function scheduleOutline(): void { clearTimeout(outline.redraw); outline.redraw = window.setTimeout(renderOutline, REDRAW_MS); }
  function markChosen(index: number): void {
    outline.lock = Date.now() + CHOSEN_MS;
    outline.active = index;
    outline.frac = 0;
    paintOutline();
  }
  function outlineListDir(t: Tab, items: readonly OutlineItem[]): string {
    const a = host.tabAlign(t);
    if (a !== 'auto') return a;
    let l = 0, r = 0;
    for (const h of items) { const d = dirOfText(h.text || ''); if (d === 'ltr') l++; else if (d === 'rtl') r++; }
    return l > r ? 'ltr' : r > l ? 'rtl' : langDir();
  }
  function renderOutline(): void {
    if (!shown()) return;
    const body = $('#outline-body');
    const t = host.active();
    body.innerHTML = '';
    outline.tab = t; outline.items = []; outline.rows = []; outline.active = -1; outline.rail = null;
    if (!t) return;
    const raw = docHeadings(t);
    if (!raw.length) {
      body.append(el('div', { class: 'side-empty ol-empty' }, el('div', { class: 'ol-e1' }, tr('sidebar.noOutline')),
        el('div', { class: 'ol-e2' }, tr('sidebar.noOutlineHint1'), el('kbd', { dir: 'ltr' }, '#'), tr('sidebar.noOutlineHint2'))));
      return;
    }
    const items = outlineModel(raw);
    const numbers = headingNumbers(items.map((h) => h.parent));
    const rail = el('nav', { class: 'ol-rail', dir: outlineListDir(t, items), 'aria-label': tr('sidebar.outline'), style: `--ol-lines:${outlineLines()}` });
    const letters = outlineNumFormat() === 'letters';
    items.forEach((h, i) => {
      const parts = host.settings().outlineNumbers === false ? [] : numbers[i] ?? [];
      const key = parts.length ? el('kbd', { class: 'ol-key' + (letters ? ' lt' : ''), dir: 'ltr', 'aria-hidden': 'true' }, letters ? headingLetter(parts[parts.length - 1] ?? 1) : headingKeyLabel(parts)) : null;
      const name = el('span', { dir: dirOfText(h.text) ?? 'auto' }, h.text || '…');
      isolatePhrases(name);
      const row = el('button', { type: 'button', class: 'outline-item k-' + h.kind + (key ? ' has-key' : ''), 'data-l': h.level, style: h.kind === 'sub' ? `--d:${h.depth}` : null, title: h.text || null },
        key, name);
      row.addEventListener('click', () => outlineGo(t, i));
      // a mouse press doesn't focus the row: focusing a half-hidden row scrolled the list under the pointer
      row.addEventListener('mousedown', (e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        body.focus({ preventScroll: true });
      });
      rail.append(row);
      outline.rows.push(row);
    });
    outline.items = items;
    outline.fill = el('i', { class: 'ol-fill', 'aria-hidden': 'true' });
    outline.mark = el('i', { class: 'ol-mark', 'aria-hidden': 'true' });
    rail.prepend(outline.fill, outline.mark);
    outline.rail = rail;
    // rows opening or closing change the rail's height after the marks were placed: place them again
    // whenever the rail changes size and when a row finishes collapsing, so the line never stays behind (#31)
    if (outline.ro) outline.ro.disconnect();
    outline.ro = new ResizeObserver(() => { if (outline.rail === rail) placeOutlineMarks(); });
    outline.ro.observe(rail);
    rail.addEventListener('transitionend', (e) => { if (e.target !== rail && e.propertyName === 'max-height' && outline.rail === rail) placeOutlineMarks(); });
    body.append(rail);
    rail.classList.add('ol-still'); // the first placement doesn't animate
    outline.fresh = true;
    updateOutlineActive(true);
    outline.fresh = false;
    requestAnimationFrame(() => requestAnimationFrame(() => rail.classList.remove('ol-still')));
  }
  function outlineActiveIndex(t: Tab): number {
    const sc = t.pane;
    if (!outline.items.length) return -1;
    if (sc.scrollTop <= 2) { outline.frac = 0; return 0; } // at the very top, the first heading
    if (sc.scrollTop + sc.clientHeight >= sc.scrollHeight - 4) { outline.frac = 1; return outline.items.length - 1; } // at the very end, the last heading
    const line = readingLine(t);
    let a = 0, ya: number | null = null, yn: number | null = null;
    for (let i = 0; i < outline.items.length; i++) {
      const y = headingTop(t, outline.items[i]);
      if (y == null) { if (t.mode !== 'source') { scheduleOutline(); break; } continue; }
      if (y <= line) { a = i; ya = y; } else { yn = y; break; }
    }
    // how far through this section the reading line is (0..1), for the rail's progress fill
    outline.frac = ya == null ? 0 : yn == null
      ? Math.min(1, sc.scrollTop / Math.max(1, sc.scrollHeight - sc.clientHeight))
      : Math.max(0, Math.min(1, (line - ya) / Math.max(1, yn - ya)));
    return a;
  }
  function updateOutlineActive(force: boolean): void {
    const t = outline.tab;
    if (!t || t !== host.active() || !outline.rows.length) return;
    const locked = Date.now() < outline.lock;
    const a = locked ? outline.active : outlineActiveIndex(t);
    if (a === outline.active && !force) { if (!locked) placeOutlineMarks(); return; }
    outline.active = a;
    paintOutline();
  }
  /** the marker sits on the active row; the fill runs down the rail to the reading position */
  function placeOutlineMarks(): void {
    const { rows, rail, mark, fill } = outline;
    let row = rows[outline.active];
    // a heading inside a group that stays closed (the list is held still under the pointer): mark its group
    if (row && row.classList.contains('shut')) { const h = outline.items[outline.active]; row = h && h.parent >= 0 ? rows[h.parent] : null; }
    if (!rail || !row) { if (mark) mark.style.opacity = '0'; if (fill) fill.style.height = '0px'; return; }
    const top = row.offsetTop, h = row.offsetHeight;
    mark.style.opacity = '1';
    mark.style.transform = `translateY(${top + 5}px)`;
    mark.style.height = Math.max(8, h - 10) + 'px';
    let next = null;
    for (let i = outline.active + 1; i < rows.length; i++) if (!rows[i].classList.contains('shut')) { next = rows[i]; break; }
    const end = next ? next.offsetTop : rail.scrollHeight;
    fill.style.height = Math.round(top + 5 + (outline.frac || 0) * Math.max(0, end - top - 5)) + 'px';
  }
  /** while rows open or close, keep the marks glued to them */
  function followOutlineMarks(ms = 420): void {
    const stop = performance.now() + ms;
    const step = (): void => { placeOutlineMarks(); if (performance.now() < stop) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  }
  function paintOutline(): void {
    const { items, rows } = outline;
    const a = outline.active;
    const cur = items[a];
    const openMain = !cur ? -1 : cur.kind === 'sub' ? cur.parent : cur.kind === 'main' ? a : -1;
    const all = !!host.settings().outlineAll;
    // While the pointer is over the list, the row under it must not move (the next click would land on
    // another heading). Only rows above the one under the pointer can move it, so only those wait: a clicked heading's
    // sub-headings (below it) open at once, groups further down close at once, groups above it close
    // when the pointer leaves the list.
    const anchor = !outline.fresh && outlineHovered() && outline.hoverRow ? rows.indexOf(outline.hoverRow) : -1;
    outline.pending = false;
    items.forEach((h, i) => {
      const row = rows[i];
      const show = h.kind !== 'sub' || all || h.parent === openMain;
      if (i < anchor) { if (show === row.classList.contains('shut')) outline.pending = true; }
      else {
        row.classList.toggle('shut', !show);
        row.tabIndex = show ? 0 : -1;
        if (show) row.removeAttribute('aria-hidden'); else row.setAttribute('aria-hidden', 'true');
      }
      row.classList.toggle('on', i === a);
      row.classList.toggle('par', !!cur && cur.kind === 'sub' && i === cur.parent);
      if (i === a) row.setAttribute('aria-current', 'location'); else row.removeAttribute('aria-current');
    });
    followOutlineMarks();
    // keep the marked row in view inside the list, once the rows have settled
    clearTimeout(outline.keepT);
    outline.keepT = window.setTimeout(() => {
      const row = rows[outline.active], box = $('#outline-body');
      if (!row || !box || outlineHovered()) return;
      const r = row.getBoundingClientRect(), b = box.getBoundingClientRect();
      if (r.top < b.top + 6) box.scrollBy({ top: r.top - b.top - 6, behavior: 'smooth' });
      else if (r.bottom > b.bottom - 6) box.scrollBy({ top: r.bottom - b.bottom + 6, behavior: 'smooth' });
    }, 300);
  }
  /** the pointer is over the outline list (see paintOutline) */
  function outlineHovered(): boolean {
    const box = $('#outline-body');
    if (!box) return false;
    if (!outline.watched) {
      outline.watched = true;
      box.addEventListener('pointerleave', () => { outline.hoverRow = null; if (outline.pending) paintOutline(); });
      box.addEventListener('pointerover', (e) => { const r = closestFrom(e.target, '.outline-item'); if (r && !r.classList.contains('shut')) outline.hoverRow = r; });
      window.addEventListener('blur', () => { if (outline.pending) setTimeout(() => { if (!box.matches(':hover')) paintOutline(); }, 0); });
    }
    return box.matches(':hover');
  }
  /** a click scrolls the document to the heading; the caret stays where it was */
  function outlineGo(t: Tab, i: number): void {
    const h = outline.items[i];
    if (!h) return;
    const y = headingTop(t, h);
    if (y == null) { if (t.mode !== 'source') jumpTo(t.crepe, h.pos); return; }
    markChosen(i);
    t.pane.scrollTo({ top: Math.max(0, t.pane.scrollTop + y - HEADING_ROOM), behavior: 'smooth' });
  }
  function outlineNumFormat(): OutlineNumFormat {
    return OUTLINE_NUM_FORMATS.find((f) => f === host.settings().outlineNumFormat) ?? 'digits';
  }
  function outlineLines(): number {
    const n = Math.round(Number(host.settings().outlineLines));
    return Number.isFinite(n) ? Math.min(OUTLINE_MAX_LINES, Math.max(1, n)) : 2;
  }
  function setOutlineLines(n: number): void {
    host.update({ outlineLines: Math.min(OUTLINE_MAX_LINES, Math.max(1, n)) });
    renderOutline();
  }
  function outlineOptions(btn: HTMLElement): void {
    const r = btn.getBoundingClientRect();
    btn.classList.add('on');
    const numbersOn = host.settings().outlineNumbers !== false;
    const format = outlineNumFormat();
    showMenu([
      { label: tr('sidebar.outlineAllOpen'), switch: () => !!host.settings().outlineAll, run: () => { host.update({ outlineAll: !host.settings().outlineAll }); paintOutline(); } },
      'sep',
      { label: tr('sidebar.outlineNumbers'), switch: () => host.settings().outlineNumbers !== false,
        run: () => { host.update({ outlineNumbers: !numbersOn }); renderOutline(); outlineOptions(btn); } },
      { label: tr('sidebar.outlineNumFormat'), dim: !numbersOn, keepOpen: true, segment: OUTLINE_NUM_FORMATS.map((f) => ({
        text: tr('sidebar.outlineFormat.' + f), title: tr('sidebar.outlineFormatTip.' + f), on: f === format,
        run: () => { host.update({ outlineNumFormat: f }); renderOutline(); } })) },
      'sep',
      { label: tr('sidebar.outlineLines'), stepper: { value: () => fa(outlineLines()),
        up: () => setOutlineLines(outlineLines() + 1), down: () => setOutlineLines(outlineLines() - 1),
        canUp: () => outlineLines() < OUTLINE_MAX_LINES, canDown: () => outlineLines() > 1 } },
      { note: tr('sidebar.outlineLinesNote') },
    ], langDir() === 'rtl' ? r.right : r.left, r.bottom + 4, () => btn.classList.remove('on'));
  }
  function onOutlineScroll(e: Event): void {
    const t = outline.tab;
    if (!t || !outline.rows.length || e.target !== t.pane) return;
    if (outline.raf) return;
    outline.raf = requestAnimationFrame(() => { outline.raf = 0; updateOutlineActive(false); });
  }
  function onOutlineScrollEnd(e: Event): void {
    const t = outline.tab;
    if (!t || e.target !== t.pane || !outline.lock) return;
    outline.lock = 0;
    // the clicked heading stays marked even if the page couldn't bring it to the top; the fill catches up
    if (outlineActiveIndex(t) !== outline.active) outline.frac = 0;
    placeOutlineMarks();
  }

  return {
    render: renderOutline,
    schedule: scheduleOutline,
    update: () => { updateOutlineActive(false); },
    onScroll: onOutlineScroll,
    onScrollEnd: onOutlineScrollEnd,
    openOptions: outlineOptions,
    chosenIn: (t, count) => (outline.tab === t && outline.items.length === count && Date.now() < outline.lock && outline.active >= 0 ? outline.active : null),
    choose: (t, count, index) => {
      if (!shown() || outline.tab !== t) return;
      if (outline.items.length !== count) renderOutline();
      if (outline.items.length === count) markChosen(index);
    },
  };
}
