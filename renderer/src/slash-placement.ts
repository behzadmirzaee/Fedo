import { offset } from '@floating-ui/dom';
import type { Middleware, MiddlewareState, Placement } from '@floating-ui/dom';
import { scrollFade } from './scroll-fade.js';

const GAP = 6;
const EDGE = 8;
const MAX_LIST = 380;
const MIN_LIST = 96;

const faded = new WeakSet<HTMLElement>();

function menuList(menu: HTMLElement): HTMLElement | null {
  const list = menu.querySelector('.menu-groups');
  return list instanceof HTMLElement ? list : null;
}

/** The lowest point the menu may reach: just above the status bar, or the window's bottom edge. */
function lowestY(): number {
  const bar = document.getElementById('statusbar');
  const bottom = bar && bar.offsetHeight > 0 ? bar.getBoundingClientRect().top : window.innerHeight;
  return bottom - EDGE;
}

function withSide(placement: Placement, side: 'top' | 'bottom'): Placement {
  const align = placement.split('-')[1];
  return align === 'start' || align === 'end' ? `${side}-${align}` : side;
}

function fitSide(state: MiddlewareState): { reset?: { placement: Placement; rects: true } } {
  const menu = state.elements.floating;
  const list = menuList(menu);
  if (!list) return {};
  if (!faded.has(list)) { faded.add(list); scrollFade(list); }

  const line = state.elements.reference.getBoundingClientRect();
  const below = lowestY() - line.bottom - GAP;
  const above = line.top - EDGE - GAP;
  const chrome = menu.offsetHeight - list.clientHeight;
  const wanted = chrome + Math.min(list.scrollHeight, MAX_LIST);
  const side = wanted <= below || below >= above ? 'bottom' : 'top';
  const room = (side === 'bottom' ? below : above) - chrome;
  const maxList = `${String(Math.max(MIN_LIST, Math.min(MAX_LIST, Math.floor(room))))}px`;

  const placement = withSide(state.placement, side);
  const sizeChanged = list.style.maxHeight !== maxList;
  list.style.maxHeight = maxList;
  if (placement === state.placement && !sizeChanged) return {};
  return { reset: { placement, rects: true } };
}

/**
 * Placement for the insert-block («/») menu: it opens above the line when the space below
 * (down to the status bar) can't hold it, shrinks to the space it has, and fades its scrolling edges.
 */
export function slashMenuPlacement(): { floatingUIOptions: { middleware: Middleware[] } } {
  const side: Middleware = { name: 'fedoSlashSide', fn: fitSide };
  return { floatingUIOptions: { middleware: [side, offset(GAP)] } };
}
