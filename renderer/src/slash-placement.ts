import { computePosition, offset, shift } from '@floating-ui/dom';
import type { Placement } from '@floating-ui/dom';

const GAP = 6;
const EDGE = 8;

interface CaretBox { left: number; right: number; top: number; bottom: number }

/** The lowest point the menu may reach: just above the status bar, or the window's bottom edge. */
function lowestY(): number {
  const bar = document.getElementById('statusbar');
  const bottom = bar && bar.offsetHeight > 0 ? bar.getBoundingClientRect().top : window.innerHeight;
  return bottom - EDGE;
}

function caretLineDir(): string | null {
  const node = window.getSelection()?.anchorNode;
  const block = node instanceof Element ? node : node?.parentElement;
  const line = block?.closest('p, h1, h2, h3, h4, h5, h6');
  return line ? getComputedStyle(line).direction : null;
}

/** The menu starts where the line starts: an English line in a Persian window opens it from the left. */
function placementFor(menu: HTMLElement, side: 'top' | 'bottom'): Placement {
  const lineDir = caretLineDir();
  const same = !lineDir || lineDir === getComputedStyle(menu).direction;
  return `${side}-${same ? 'start' : 'end'}`;
}

/**
 * Places the insert-block («/») menu at the caret: below the line, or above it when the space
 * below (down to the status bar) can't hold the whole menu.
 */
export function placeSlashMenu(menu: HTMLElement, caret: CaretBox): void {
  const below = lowestY() - caret.bottom - GAP;
  const above = caret.top - EDGE - GAP;
  const side = menu.offsetHeight <= below || below >= above ? 'bottom' : 'top';
  const reference = { getBoundingClientRect: () => DOMRect.fromRect({ x: caret.left, y: caret.top, width: Math.max(1, caret.right - caret.left), height: caret.bottom - caret.top }) };
  void computePosition(reference, menu, {
    strategy: 'fixed',
    placement: placementFor(menu, side),
    middleware: [offset(GAP), shift({ padding: EDGE })],
  }).then(({ x, y }) => {
    menu.style.left = `${String(Math.round(x))}px`;
    menu.style.top = `${String(Math.round(y))}px`;
  });
}
