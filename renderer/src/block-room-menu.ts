// The menu that chooses how wide one block is shown.
import type { EditorView } from '@milkdown/kit/prose/view';
import { AUTO_ICON, ROOM_ICONS } from './block-room-icons.js';
import { setRoom } from './block-room-plugin.js';
import { roomFrom } from './block-room.js';
import type { Room } from './block-room.js';
import { langDir, t as tr } from './i18n.js';
import { showMenu } from './ui.js';

const GAP = 6;

/** Opens it under `anchor`, the button of the block. */
export function chooseRoom(view: EditorView, block: HTMLElement, anchor: HTMLElement): void {
  const now = roomFrom(block.dataset.nvRoom);
  const item = (room: Room | null, icon: string, name: Room | 'auto'): unknown => ({
    icon, label: tr(`block.room.${name}`), hint: tr(`block.room.${name}Hint`), checked: now === room, run: () => { setRoom(view, block, room); },
  });
  const { left, right, bottom } = anchor.getBoundingClientRect();
  showMenu([item(null, AUTO_ICON, 'auto'), item('text', ROOM_ICONS.text, 'text'), item('wide', ROOM_ICONS.wide, 'wide')], langDir() === 'rtl' ? right : left, bottom + GAP);
}
