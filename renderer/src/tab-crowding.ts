// When tab names no longer fit, only the active tab keeps its ×, so the others show more of their name (like Chrome).

const CROWDED = 'crowded';

const cutOff = (name: HTMLElement): boolean => name.scrollWidth > name.clientWidth + 1;
/** a horizontal tab at its full width cuts a long name anyway: that is not crowding */
const shrunk = (tab: HTMLElement): boolean => tab.offsetWidth < parseFloat(getComputedStyle(tab).maxWidth) - 1;

function isCrowded(strip: HTMLElement, vertical: boolean): boolean {
  return [...strip.querySelectorAll<HTMLElement>('.tab:not(.active, .renaming)')].some((tab) => {
    const name = tab.querySelector<HTMLElement>('.t-title');
    return !!name && cutOff(name) && (vertical || shrunk(tab));
  });
}

/** Marks the tab strip while its names are cut. Returns the check to run after the tabs are redrawn. */
export function watchTabCrowding(stripOf: () => HTMLElement | null, isVertical: () => boolean): () => void {
  const check = (): void => {
    const strip = stripOf();
    if (!strip) return;
    // always measured with every × in place, so the answer doesn't flip back and forth
    strip.classList.remove(CROWDED);
    strip.classList.toggle(CROWDED, isCrowded(strip, isVertical()));
  };
  window.addEventListener('resize', check);
  void document.fonts.ready.then(check);
  return check;
}
