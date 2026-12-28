// Keeps the chosen width of each block (block-room.ts) in the editor and marks the block with it; style.css does the rest.
import { Plugin, PluginKey } from '@milkdown/kit/prose/state';
import { Decoration, DecorationSet } from '@milkdown/kit/prose/view';
import type { EditorState } from '@milkdown/kit/prose/state';
import type { EditorView } from '@milkdown/kit/prose/view';
import type { MilkdownPlugin } from '@milkdown/kit/ctx';
import { $prose } from '@milkdown/kit/utils';
import { movedRooms, placeRooms, savedRooms, withRoom } from './block-room.js';
import type { Room, RoomState, SavedRoom } from './block-room.js';

/** where the widths of the document are remembered */
export interface RoomMemory {
  saved: () => SavedRoom[];
  keep: (rooms: SavedRoom[]) => void;
}
type Change = { pos: number; room: Room | null } | { rooms: SavedRoom[] };

const key = new PluginKey<RoomState>('nv-block-room');

function marks(state: EditorState): DecorationSet {
  const { at } = key.getState(state) ?? { at: new Map<number, Room>() };
  return DecorationSet.create(state.doc, [...at].flatMap(([pos, room]) => {
    const node = state.doc.nodeAt(pos);
    return node ? [Decoration.node(pos, pos + node.nodeSize, { 'data-nv-room': room })] : [];
  }));
}

function blockPos(view: EditorView, block: HTMLElement): number | null {
  let found: number | null = null;
  view.state.doc.descendants((node, pos) => {
    if (found === null && view.nodeDOM(pos) === block) found = pos;
    return found === null && !node.isTextblock;
  });
  return found;
}

export function setRoom(view: EditorView, block: HTMLElement, room: Room | null): void {
  const pos = blockPos(view, block);
  if (pos !== null) change(view, { pos, room });
}
/** The widths kept for a document that got its name only after it was opened. */
export const bringRooms = (view: EditorView, rooms: SavedRoom[]): void => { change(view, { rooms }); };
const change = (view: EditorView, what: Change): void => { view.dispatch(view.state.tr.setMeta(key, what).setMeta('addToHistory', false)); };

/** the width chosen for each block that stands on the page itself, in order */
export function pageRooms(view: EditorView): (Room | null)[] {
  const list: (Room | null)[] = [];
  view.state.doc.forEach((_node, pos) => { list.push(key.getState(view.state)?.at.get(pos) ?? null); });
  return list;
}

export function blockRooms(memory: RoomMemory): MilkdownPlugin {
  return $prose(() => new Plugin<RoomState>({
    key,
    state: {
      init: (_config, state) => placeRooms(state.doc, memory.saved()),
      apply(tr, rooms) {
        const what = tr.getMeta(key) as Change | undefined;
        if (!what) return movedRooms(rooms, tr);
        return 'rooms' in what ? placeRooms(tr.doc, what.rooms) : withRoom(rooms, what.pos, what.room);
      },
    },
    props: { decorations: marks },
    view() {
      let kept = JSON.stringify(memory.saved());
      return {
        update(now, before) {
          const rooms = key.getState(now.state);
          if (!rooms || (rooms === key.getState(before) && now.state.doc === before.doc)) return;
          if (!rooms.at.size && !rooms.lost.length && kept === '[]') return;
          const saved = savedRooms(now.state.doc, rooms), text = JSON.stringify(saved);
          if (text === kept) return;
          kept = text;
          memory.keep(saved);
        },
      };
    },
  }));
}
