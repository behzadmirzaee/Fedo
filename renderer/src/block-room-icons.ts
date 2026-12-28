// How the three widths of a block look on its button and in its menu.
import type { Room } from './block-room.js';

/** the button in the column tools; it is about the whole table */
export const TABLE_ROOM_TOOL = 'nv_table_room';

const svg = (name: string, inside: string): string => `<svg class="r-${name}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inside}</svg>`;
const LINES = '<path d="M4 5h16M4 19h16" opacity=".4"></path>';
export const AUTO_ICON = svg('auto', '<path d="M8 8l-4 4l4 4M16 8l4 4l-4 4M4 12h16"></path>');
export const ROOM_ICONS: Record<Room, string> = {
  text: svg('text', `${LINES}<rect x="8" y="9" width="8" height="6" rx="1.5"></rect>`),
  wide: svg('wide', `${LINES}<rect x="3" y="9" width="18" height="6" rx="1.5"></rect>`),
};
/** all three icons: the stylesheet shows the one of the width that is chosen */
export const ROOM_ICON = `<span class="room-i">${AUTO_ICON}${ROOM_ICONS.text}${ROOM_ICONS.wide}</span>`;
