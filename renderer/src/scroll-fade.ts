const EDGE = 2;

function paintFade(box: HTMLElement): void {
  const more = box.scrollHeight - box.clientHeight > EDGE;
  box.classList.toggle('fade-top', more && box.scrollTop > EDGE);
  box.classList.toggle('fade-bottom', more && box.scrollTop + box.clientHeight < box.scrollHeight - EDGE);
}

/** Fades the top or bottom edge of a scrolling list while more items are hidden past it. */
export function scrollFade(box: HTMLElement): void {
  box.classList.add('scroll-fade');
  box.addEventListener('scroll', () => { paintFade(box); }, { passive: true });
  new ResizeObserver(() => { paintFade(box); }).observe(box);
  requestAnimationFrame(() => { paintFade(box); });
}
