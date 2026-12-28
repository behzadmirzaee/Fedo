// Marks the blocks that are shown wider than the text while the page width is smart; style.css does the rest.
import { textWidth, wideStep } from './smart-width.js';
import type { BlockStep } from './smart-width.js';

export interface SmartLook { size: number; letters: number }
let look: SmartLook | null = null;

/** the size of the text while the width is smart, else null */
export const smartTextSize = (): number | null => look?.size ?? null;
/** the width of the text while it is smart, else null */
export const smartTextWidth = (): number | null => look && textWidth(look.size, look.letters);

export function setSmartLook(now: SmartLook | null): void {
  look = now;
  document.documentElement.classList.toggle('smart-width', now !== null);
}

export function setStep(block: HTMLElement, step: BlockStep | null): void {
  if (block.dataset.wide === (step ?? undefined)) return;
  if (step) block.dataset.wide = step; else delete block.dataset.wide;
}
/** Gives a block the room it needs, in pixels of the page; 0 for a block that is fine in the text's width. */
export function widen(block: HTMLElement, need: number): void {
  const text = smartTextWidth();
  setStep(block, text === null ? null : wideStep(need, text));
}
export function widenPicture(block: HTMLElement, need: number): void {
  const text = smartTextWidth();
  setStep(block, text !== null && need > text ? 'picture' : null);
}

const watch = new ResizeObserver((entries) => {
  for (const { target } of entries) if (target instanceof HTMLElement && target.clientWidth) target.style.setProperty('--pane-width', `${String(target.clientWidth)}px`);
});
/** Wide blocks end before the edge of this pane. */
export function watchPaneWidth(page: HTMLElement): void { watch.observe(page); }
