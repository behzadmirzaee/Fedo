/** between a menu and its submenu */
const GAP = 6;
/** between a submenu and the edge of the window */
const EDGE = 8;

/**
 * Where the left edge of a submenu goes, in the window: on the side the language reads towards, else on
 * the other side, and over its menu when neither has room.
 */
export function submenuLeft(menu: { left: number; right: number }, width: number, windowWidth: number, dir: 'ltr' | 'rtl'): number {
  const right = menu.right + GAP;
  const left = menu.left - GAP - width;
  const last = windowWidth - EDGE - width;
  const fits = (x: number): boolean => x >= EDGE && x <= last;
  const [first, second] = dir === 'ltr' ? [right, left] : [left, right];
  if (fits(first)) return first;
  if (fits(second)) return second;
  return Math.max(EDGE, Math.min(first, last));
}
