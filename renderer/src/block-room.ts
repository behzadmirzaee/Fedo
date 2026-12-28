// The width a person chose for one block (automatic, the text's, or wide): which block it belongs to, also after edits
// and in a file that is opened again. Nothing of it is written into the document.
import type { Node } from '@milkdown/kit/prose/model';
import type { Transaction } from '@milkdown/kit/prose/state';

export const ROOMS = ['text', 'wide'] as const;
/** no room chosen means automatic */
export type Room = (typeof ROOMS)[number];
const KINDS = ['table', 'code_block', 'image-block'] as const;
type BlockKind = (typeof KINDS)[number];

/** a chosen width as it is kept: the block is found again by its kind and how it begins */
export interface SavedRoom { kind: BlockKind; key: string; nth: number; room: Room }
/** `lost`: of blocks that are not in the document now, for when they come back (undo, cut and paste) */
export interface RoomState { at: ReadonlyMap<number, Room>; lost: readonly SavedRoom[] }

const LOST_MAX = 50;
/** this much of a block tells it apart; an image can be a megabyte of data */
const KEY_TEXT = 300;

const isOneOf = <T extends string>(list: readonly T[], value: unknown): value is T => list.some((one) => one === value);
export const roomFrom = (value: unknown): Room | null => (isOneOf(ROOMS, value) ? value : null);
const kindOf = (node: Node | null): BlockKind | null => (node && isOneOf(KINDS, node.type.name) ? node.type.name : null);

function isSaved(value: unknown): value is SavedRoom {
  if (typeof value !== 'object' || value === null) return false;
  const { kind, key, nth, room } = value as Partial<Record<keyof SavedRoom, unknown>>;
  return isOneOf(KINDS, kind) && typeof key === 'string' && typeof nth === 'number' && isOneOf(ROOMS, room);
}
export const readRooms = (value: unknown): SavedRoom[] => (Array.isArray(value) ? value.filter(isSaved) : []);

function shortHash(text: string): string {
  let hash = 5381;
  for (let i = 0; i < text.length; i++) hash = (Math.imul(hash, 33) ^ text.charCodeAt(i)) >>> 0;
  return hash.toString(36);
}
function beginning(node: Node): string {
  if (node.type.name === 'table') {
    // the file keeps no space at the ends of a cell
    const cells: string[] = [];
    node.firstChild?.forEach((cell) => { cells.push(cell.textContent.trim()); });
    return cells.some(Boolean) ? JSON.stringify(cells) : '';
  }
  return node.type.name === 'code_block' ? node.textContent : String(node.attrs.src ?? '');
}
const keys = new WeakMap<Node, string>();
/** '' for an empty block, which is like any other empty one */
function keyOf(node: Node): string {
  const known = keys.get(node);
  if (known !== undefined) return known;
  const text = beginning(node);
  const key = text && shortHash(text.length > KEY_TEXT ? `${text.slice(0, KEY_TEXT)}${node.type.name === 'image-block' ? String(text.length) : ''}` : text);
  keys.set(node, key);
  return key;
}

interface Found { pos: number; kind: BlockKind; key: string; nth: number }
function blocksOf(doc: Node): Found[] {
  const found: Found[] = [];
  const seen = new Map<string, number>();
  doc.descendants((node, pos) => {
    const kind = kindOf(node);
    if (!kind) return !node.isTextblock;
    const key = keyOf(node), id = `${kind} ${key}`, nth = seen.get(id) ?? 0;
    seen.set(id, nth + 1);
    found.push({ pos, kind, key, nth });
    return false;
  });
  return found;
}

/** gives each saved width to its block; the ones whose block is not here stay in `lost` */
function place(doc: Node, saved: readonly SavedRoom[], taken: ReadonlyMap<number, Room> = new Map()): RoomState {
  if (!saved.length) return { at: taken, lost: [] };
  const at = new Map(taken);
  const lost: SavedRoom[] = [];
  const blocks = blocksOf(doc);
  for (const entry of saved) {
    const same = entry.key ? blocks.filter((b) => b.kind === entry.kind && b.key === entry.key && !at.has(b.pos)) : [];
    const block = same.find((b) => b.nth === entry.nth) ?? same[0];
    if (block) at.set(block.pos, entry.room); else if (entry.key) lost.push(entry);
  }
  return { at, lost: lost.slice(-LOST_MAX) };
}
export const placeRooms = (doc: Node, saved: readonly SavedRoom[]): RoomState => place(doc, saved);

export function savedRooms(doc: Node, { at, lost }: RoomState): SavedRoom[] {
  if (!at.size) return [...lost];
  const here = blocksOf(doc).flatMap(({ pos, kind, key, nth }) => { const room = at.get(pos); return room ? [{ kind, key, nth, room }] : []; });
  return [...lost, ...here];
}

export function withRoom(state: RoomState, pos: number, room: Room | null): RoomState {
  const at = new Map(state.at);
  if (room) at.set(pos, room); else at.delete(pos);
  return { ...state, at };
}

/** the widths after an edit: they go where their blocks went */
export function movedRooms(state: RoomState, tr: Transaction): RoomState {
  if (!tr.docChanged || (!state.at.size && !state.lost.length)) return state;
  const at = new Map<number, Room>();
  const gone: { pos: number; room: Room; end: number }[] = [];
  for (const [pos, room] of state.at) {
    const { pos: now, deletedAfter } = tr.mapping.mapResult(pos, 1);
    if (!deletedAfter && kindOf(tr.doc.nodeAt(now))) at.set(now, room);
    else gone.push({ pos, room, end: pos + (tr.before.nodeAt(pos)?.nodeSize ?? 1) });
  }
  const before = gone.length ? blocksOf(tr.before) : [];
  let next = place(tr.doc, state.lost, at);
  for (const { pos, room, end } of gone) {
    const block = before.find((b) => b.pos === pos);
    if (!block) continue;
    const { kind, key, nth } = block;
    const found = place(tr.doc, [{ kind, key, nth, room }], next.at);
    // a block that is replaced where it stands, such as a picture with a new address, keeps its width
    const start = tr.mapping.map(pos, -1);
    const replaced = found.at.size === next.at.size && start !== tr.mapping.map(end, 1) && !next.at.has(start) && kindOf(tr.doc.nodeAt(start)) === kind;
    next = replaced ? withRoom(next, start, room) : { at: found.at, lost: [...next.lost, ...found.lost].slice(-LOST_MAX) };
  }
  return next;
}
