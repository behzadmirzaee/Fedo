// The editor fixes an image's height once, when it loads, from the page width at that moment. When the page gets
// narrower later (window, sidebar, split view, a tab opened in the background) the picture was cropped.

import { pictureNeed } from './smart-width.js';
import { widenPicture } from './wide-blocks.js';

/** the height that goes with the width the image has now */
function fit(host: HTMLElement): void {
  const img = host.querySelector<HTMLImageElement>(':scope > .image-wrapper img');
  if (!img?.naturalWidth || !img.isConnected) return;
  widenPicture(host, pictureNeed(img.naturalWidth, img.naturalHeight));
  const cs = getComputedStyle(host);
  const hostW = host.clientWidth - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0);
  if (hostW <= 0) return; // hidden tab: done when it shows
  const w = Math.min(img.naturalWidth, hostW);
  const origin = w * (img.naturalHeight / img.naturalWidth);
  const o = Number(img.dataset.origin);
  const h = Number(img.dataset.height);
  const ratio = o > 0 && h > 0 ? h / o : 1; // a height the user dragged by hand is kept as a ratio
  const next = origin * ratio;
  if (Math.abs((parseFloat(img.style.height) || 0) - next) < 0.5) return;
  img.dataset.origin = origin.toFixed(2);
  img.dataset.height = next.toFixed(2);
  img.style.height = `${next.toFixed(2)}px`;
}

/** Keeps every image block's height in step with its real width, from now on. */
export function keepImagesFitted(): void {
  const watch = new ResizeObserver((entries) => { for (const { target } of entries) if (target instanceof HTMLElement) fit(target); });
  document.addEventListener('load', (e) => {
    const img = e.target;
    if (!(img instanceof HTMLImageElement)) return;
    const host = img.closest<HTMLElement>('.milkdown-image-block');
    if (!host || !img.closest('.image-wrapper')) return;
    watch.observe(host);
    requestAnimationFrame(() => { fit(host); }); // after the editor's own sizing on load
  }, true);
}
