const EDGE = 2;

/**
 * Fades the side of a sideways-scrolling box that hides more of its content.
 * The classes go on `frame` (default: the box itself). Returns a function that stops watching.
 */
export function sideFade(box: HTMLElement, frame: HTMLElement = box): () => void {
  const paint = (): void => {
    const hidden = box.scrollWidth - box.clientWidth;
    const at = Math.abs(box.scrollLeft);
    const rtl = getComputedStyle(box).direction === 'rtl';
    const start = hidden > EDGE && at > EDGE, end = hidden > EDGE && at < hidden - EDGE;
    frame.classList.toggle('fade-left', rtl ? end : start);
    frame.classList.toggle('fade-right', rtl ? start : end);
  };
  box.addEventListener('scroll', paint, { passive: true });
  const watch = new ResizeObserver(paint);
  watch.observe(box);
  for (const child of box.children) watch.observe(child);
  requestAnimationFrame(paint);
  return () => { watch.disconnect(); box.removeEventListener('scroll', paint); };
}
