/** between a menu and its submenu */
const GAP = 6;
/** between a submenu and the edge of the window */
const EDGE = 8;

interface Size { width: number; height: number }
interface Opening {
  menu: { left: number; right: number };
  /** the item it opens from */
  item: { top: number; bottom: number };
  submenu: Size;
  room: Size;
  dir: 'ltr' | 'rtl';
}

const within = (value: number, least: number, most: number): number => Math.max(least, Math.min(value, most));

/**
 * Where a submenu goes in the window, always whole: beside its menu, on the side the language reads towards
 * when it fits there. With no room on either side it lies over the menu, under or above its item: it opens
 * while the mouse rests on that item, and the click that follows has to reach the item, not the submenu.
 */
export function submenuPlace({ menu, item, submenu, room, dir }: Opening): { left: number; top: number } {
  const before = { left: menu.left - GAP - submenu.width, space: menu.left - GAP - EDGE };
  const after = { left: menu.right + GAP, space: room.width - EDGE - menu.right - GAP };
  const [reading, other] = dir === 'ltr' ? [after, before] : [before, after];
  const side = reading.space < submenu.width && other.space > reading.space ? other : reading;
  const left = within(side.left, EDGE, Math.max(EDGE, room.width - EDGE - submenu.width));
  const lowest = Math.max(EDGE, room.height - EDGE - submenu.height);
  if (side.space >= submenu.width) return { left, top: within(item.top - GAP, EDGE, lowest) };
  return { left, top: item.bottom <= lowest ? item.bottom : within(item.top - submenu.height, EDGE, lowest) };
}

/** Puts an open submenu at the item it belongs to; both live in `menu`. */
export function placeSubmenu(submenu: HTMLElement, item: HTMLElement, menu: HTMLElement, dir: 'ltr' | 'rtl'): void {
  const box = menu.getBoundingClientRect();
  const { left, top } = submenuPlace({
    menu: box,
    item: item.getBoundingClientRect(),
    submenu: { width: submenu.offsetWidth, height: submenu.offsetHeight },
    room: { width: window.innerWidth, height: window.innerHeight },
    dir,
  });
  submenu.style.left = `${String(left - box.left - menu.clientLeft)}px`;
  submenu.style.top = `${String(top - box.top - menu.clientTop)}px`;
}
