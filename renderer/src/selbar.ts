// The selection toolbar while the mouse is selecting text.
// - While the button is held over the text the toolbar is hidden and ignores the pointer, so dragging
//   past it (e.g. upwards over several lines) never hovers its colour button or stops the selection.
//   It appears where the mouse was let go.
// - After a downward multi-line drag it sits under the last selected line (next to the pointer, out of the
//   way of the text); after an upward drag, above the first line, as before.
// - The colour panel opens on hover only after the pointer rests on «آ» and no button is held.

import { closeMenu } from './ui.js';

const HOVER_DELAY = 250;
let below = null; // the toolbar element that should sit under its selection, until the next mouse/key action

/** client rect of the selection's last line */
function lastLineRect(view) {
  const { to } = view.state.selection;
  try { return view.coordsAtPos(to, -1); } catch { return null; }
}

function placeBelow(bar) {
  if (bar !== below || bar.dataset.show !== 'true') return;
  const view = bar._nvView;
  if (!view) return;
  const r = lastLineRect(view);
  if (!r) return;
  const box = bar.getBoundingClientRect();
  // a hidden toolbar (e.g. while the assistant's card is open) measures as 0 × 0: moving it would never
  // settle, and every move triggers this again
  if (!box.width || !box.height) return;
  const want = r.bottom + 10;
  if (want + box.height > window.innerHeight - 8) return; // no room under it: keep the place it chose
  // the toolbar sits inside the zoomed page: its style.top is in the page's own pixels, while the rects are
  // on-screen pixels (zoom × larger). Without the scale every move overshot, the move itself fired the
  // observer again and the app froze at 200% zoom (#34).
  const scale = bar.offsetHeight ? box.height / bar.offsetHeight : 1;
  const cur = parseFloat(bar.style.top) || 0;
  const delta = (want - box.top) / (scale || 1);
  if (Math.abs(delta) <= 1) return;
  // a last guard: never more than a few corrections in a row without a frame in between
  const now = performance.now();
  if (now - (bar._nvMoveAt || 0) > 50) bar._nvMoves = 0;
  bar._nvMoveAt = now;
  if (++bar._nvMoves > 4) return;
  bar.style.top = cur + delta + 'px';
}

/** `find` gives the tab's editor view for an element; `openColor` opens the colour panel of a toolbar button */
export function installSelectionBar(find, openColor) {
  const root = document.documentElement;
  const watched = new WeakSet();

  const watch = (bar, view) => {
    bar._nvView = view;
    if (watched.has(bar)) return;
    watched.add(bar);
    // the toolbar repositions itself on scroll or layout changes; keep it under the selection then too
    new MutationObserver(() => placeBelow(bar)).observe(bar, { attributes: true, attributeFilter: ['style', 'data-show'] });
  };

  document.addEventListener('mousedown', (e: MouseEvent & { target: Element }) => {
    below = null;
    if (e.button !== 0) return;
    const pm = e.target.closest && e.target.closest('.milkdown .ProseMirror');
    if (!pm) return;
    root.classList.add('nv-selecting');
    // a colour panel left open from the previous selection goes away when a new one starts
    if (document.querySelector('.menu.color-panel')) closeMenu();
  }, true);

  window.addEventListener('mouseup', (e) => {
    if (!root.classList.contains('nv-selecting')) return;
    root.classList.remove('nv-selecting');
    const hit = find(e.target) || find(document.activeElement);
    if (!hit) return;
    const { view, pane } = hit;
    const sel = view.state.selection;
    if (sel.empty) return;
    const bar = pane.querySelector('.milkdown-toolbar');
    if (!bar) return;
    watch(bar, view);
    // a downward drag over more than one line: under the last line; otherwise the usual place above
    let multi = false;
    try { multi = view.coordsAtPos(sel.to, -1).top - view.coordsAtPos(sel.from, 1).top > 4; } catch { /* keep above */ }
    if (sel.head > sel.anchor && multi) {
      below = bar;
      // the toolbar updates a moment after the selection settles
      setTimeout(() => placeBelow(bar), 0);
      setTimeout(() => placeBelow(bar), 260);
    }
  }, true);

  window.addEventListener('blur', () => root.classList.remove('nv-selecting'));

  // Milkdown re-checks a toolbar only when its own editor changes, so in split view the other
  // document's toolbar stayed open after a click or a Tab into this one (#85)
  const hideOtherBars = (e: Event) => {
    const target = e.target;
    if (!(target instanceof Element)) return;
    const pane = target.closest('.pane');
    if (!pane || !target.closest('.milkdown .ProseMirror')) return;
    document.querySelectorAll<HTMLElement>('.milkdown-toolbar[data-show="true"]').forEach((bar) => {
      if (!pane.contains(bar)) bar.dataset.show = 'false';
    });
  };
  document.addEventListener('mousedown', hideOtherBars, true);
  document.addEventListener('focusin', hideOtherBars, true);

  // A selection drag that ends outside the text (margin, sidebar, top bar, even outside the window)
  // must leave the editor ready to type over the selection (#37). Over the top bar's drag area Windows
  // can swallow the mouseup entirely, so a plain move with no button held also ends the drag.
  let drag = null; // { view } from the mousedown on the text until the drag is over
  const endDrag = (lost) => {
    const d = drag;
    drag = null;
    if (!d) return;
    if (lost) document.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, button: 0 })); // let the editor finish its drag
    setTimeout(() => {
      const view = d.view;
      if (!view || !view.dom.isConnected || view.state.selection.empty) return;
      const a = document.activeElement;
      if (a && (view.dom.contains(a) || a.closest('input, textarea, [contenteditable="true"], .menu, .popover, .overlay, .cm-editor'))) return;
      view.focus();
    }, 0);
  };
  document.addEventListener('mousedown', (e: MouseEvent & { target: Element }) => {
    drag = null;
    if (e.button !== 0 || !(e.target.closest && e.target.closest('.milkdown .ProseMirror'))) return;
    const hit = find(e.target);
    if (hit) drag = { view: hit.view };
  }, true);
  window.addEventListener('mouseup', () => endDrag(false), true);
  window.addEventListener('mousemove', (e) => { if (drag && !(e.buttons & 1)) { root.classList.remove('nv-selecting'); endDrag(true); } }, true);
  window.addEventListener('focus', () => endDrag(false));
  // the block handle's + adds a block on pointer-up; it only counts when the press began on it too,
  // so letting go of a text selection over it never adds a block
  let downOn = null;
  document.addEventListener('pointerdown', (e: PointerEvent & { target: Element }) => { downOn = e.target.closest && e.target.closest('.milkdown-block-handle .operation-item'); }, true);
  document.addEventListener('pointerup', (e: PointerEvent & { target: Element }) => {
    const item = e.target.closest && e.target.closest('.milkdown-block-handle .operation-item');
    if (item && item !== downOn) { e.stopPropagation(); e.preventDefault(); }
    downOn = null;
  }, true);
  document.addEventListener('keydown', () => { below = null; }, true);

  // colour panel on hover: only after a short rest, and never while a button is held
  let hoverT = null;
  document.addEventListener('mouseover', (e: MouseEvent & { target: Element }) => {
    const b = e.target.closest && e.target.closest('[data-toolbar-item="nv-color"]');
    if (!b) return;
    clearTimeout(hoverT);
    if (e.buttons || root.classList.contains('nv-selecting')) return;
    hoverT = setTimeout(() => { if (b.matches(':hover')) openColor(b); }, HOVER_DELAY);
  });
  document.addEventListener('mouseout', (e: MouseEvent & { target: Element; relatedTarget: Node }) => {
    const b = e.target.closest && e.target.closest('[data-toolbar-item="nv-color"]');
    if (b && !b.contains(e.relatedTarget)) clearTimeout(hoverT);
  });
}
