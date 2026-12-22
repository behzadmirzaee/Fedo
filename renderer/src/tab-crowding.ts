// When tab names no longer fit, only the active tab keeps its ×, so the others show more of their name (like Chrome).

const CROWDED = 'crowded';
const PACKED = 'packed';

/** a horizontal name stops growing at its own limit: cut there, it is just long, not squeezed */
function squeezed(name: HTMLElement): boolean {
  const cut = name.scrollWidth > name.clientWidth + 1;
  const limit = parseFloat(getComputedStyle(name).maxWidth);
  return cut && !(name.clientWidth >= limit - 1);
}

/** Marks the tab strip while its names are cut. Returns the check to run after the tabs change. */
export function watchTabCrowding(stripOf: () => HTMLElement | null): () => void {
  const check = (): void => {
    const strip = stripOf();
    if (!strip) return;
    // always measured with every × in place, so the answer doesn't flip back and forth
    strip.classList.remove(CROWDED, PACKED);
    const names = [...strip.querySelectorAll<HTMLElement>('.tab:not(.active, .renaming) .t-title')];
    strip.classList.toggle(CROWDED, names.some(squeezed));
    strip.classList.toggle(PACKED, strip.scrollWidth > strip.clientWidth);
    strip.scrollLeft = 0;
  };
  window.addEventListener('resize', check);
  void document.fonts.ready.then(check);
  return check;
}
