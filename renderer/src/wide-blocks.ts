// Marks the blocks that are shown wider than the text while the page width is smart; style.css does the rest.
import { smartText, wideStep } from './smart-width.js';
import type { WideStep } from './smart-width.js';

let size: number | null = null;

/** the size of the text while the width is smart, else null */
export const smartTextSize = (): number | null => size;

export function setSmartTextSize(now: number | null): void {
  size = now;
  document.documentElement.classList.toggle('smart-width', now !== null);
}

/** Gives a block the room it needs, in pixels of the page; 0 for a block that is fine in the text's width. */
export function widen(block: HTMLElement, need: number, widest?: WideStep): void {
  const step = size === null ? null : wideStep(need, smartText(size), widest);
  if (block.dataset.wide === (step ?? undefined)) return;
  if (step) block.dataset.wide = step; else delete block.dataset.wide;
}

const watch = new ResizeObserver((entries) => {
  for (const { target } of entries) if (target instanceof HTMLElement && target.clientWidth) target.style.setProperty('--pane-width', `${String(target.clientWidth)}px`);
});
/** Wide blocks end before the edge of this pane. */
export function watchPaneWidth(page: HTMLElement): void { watch.observe(page); }
