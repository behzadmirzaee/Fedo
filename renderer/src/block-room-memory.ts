// The chosen widths of blocks, remembered for each document as its place and safe mode are.
import { readRooms } from './block-room.js';
import type { SavedRoom } from './block-room.js';
import { FILE_MEMORY_MAX } from './default-settings.js';
import { memoryKey } from './file-names.js';
import { withNewest } from './recent-map.js';
import type { Settings, Tab } from './types.js';

type RoomTab = Pick<Tab, 'path' | 'telegramId' | 'draftId' | 'rooms'>;
const keyFor = (t: RoomTab): string | null => memoryKey(t) ?? t.draftId;

export const roomsKept = (settings: Settings, t: RoomTab): SavedRoom[] => readRooms(settings.blockWidths[keyFor(t) ?? '']);

/** Under the name the document has now: also call it when that name changes. */
export function rememberRooms(settings: Settings, t: RoomTab): void {
  const key = keyFor(t);
  if (!key || !t.rooms || (!t.rooms.length && !(key in settings.blockWidths))) return;
  if (t.rooms.length) settings.blockWidths = withNewest(settings.blockWidths, key, t.rooms, FILE_MEMORY_MAX);
  else settings.blockWidths = Object.fromEntries(Object.entries(settings.blockWidths).filter(([name]) => name !== key));
}
