import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Schema } from '@milkdown/kit/prose/model';
import { EditorState } from '@milkdown/kit/prose/state';
import '../helpers/ts.mjs';

const { movedRooms, placeRooms, readRooms, savedRooms, withRoom } = await import('../../renderer/src/block-room.ts');

const schema = new Schema({ nodes: {
  doc: { content: 'block+' }, text: {},
  paragraph: { group: 'block', content: 'text*' },
  code_block: { group: 'block', content: 'text*', code: true },
  'image-block': { group: 'block', attrs: { src: {} } },
} });
const tables = new Schema({ nodes: { doc: { content: 'table+' }, table: { content: 'row+' }, row: { content: 'cell+' }, cell: { content: 'text*' }, text: {} } });
const code = (text) => schema.node('code_block', null, text ? [schema.text(text)] : []);
const picture = (src) => schema.node('image-block', { src });
const line = (text) => schema.node('paragraph', null, [schema.text(text)]);
const docOf = (...blocks) => EditorState.create({ doc: schema.node('doc', null, blocks) });
const places = (rooms) => [...rooms.at];

test('a chosen width is found again in the same document, and among blocks that are alike', () => {
  const { doc } = docOf(code('a'), line('x'), code('a'), code('b'));
  const rooms = withRoom(placeRooms(doc, []), 6, 'wide');
  const saved = savedRooms(doc, rooms);
  assert.equal(saved.length, 1);
  assert.equal(saved[0].nth, 1);
  assert.deepEqual(places(placeRooms(doc, saved)), [[6, 'wide']]);
  assert.deepEqual(places(placeRooms(docOf(line('new line'), code('a'), code('b')).doc, saved)), [[10, 'wide']]);
});

test('it goes with its block through edits, and comes back when the block does', () => {
  const state = docOf(line('x'), code('a'), code('b'));
  let rooms = withRoom(placeRooms(state.doc, []), 3, 'text');
  const written = state.tr.insertText('more', 1).insertText('!', 9);
  rooms = movedRooms(rooms, written);
  assert.deepEqual(places(rooms), [[7, 'text']]);
  const after = state.apply(written);
  const node = after.doc.nodeAt(7);
  const cut = after.tr.delete(7, 7 + node.nodeSize);
  rooms = movedRooms(rooms, cut);
  assert.deepEqual(places(rooms), [], 'not on the block after it');
  assert.equal(savedRooms(cut.doc, rooms).length, 1);
  const pasted = after.apply(cut).tr.insert(0, node);
  assert.deepEqual(places(movedRooms(rooms, pasted)), [[0, 'text']]);
});

test('a picture with a new address keeps it', () => {
  const state = docOf(line('x'), picture('a.png'), line('y'));
  const rooms = withRoom(placeRooms(state.doc, []), 3, 'wide');
  assert.deepEqual(places(movedRooms(rooms, state.tr.setNodeMarkup(3, null, { src: 'b.png' }))), [[3, 'wide']]);
});

test('an empty block is not taken for another, and broken settings are left out', () => {
  const { doc } = docOf(code(''), code(''));
  assert.deepEqual(places(placeRooms(doc, savedRooms(doc, withRoom(placeRooms(doc, []), 0, 'wide')))), []);
  assert.deepEqual(readRooms('x'), []);
  assert.deepEqual(readRooms([null, { kind: 'table' }, { kind: 'table', key: 'k', nth: 0, room: 'huge' }]), []);
});

test('a table keeps its width when a heading begins or ends with a space, which the file does not keep', () => {
  const cell = (text) => tables.node('cell', null, [tables.text(text)]);
  const table = (...headings) => tables.node('doc', null, [tables.node('table', null, [tables.node('row', null, headings.map(cell))])]);
  const saved = savedRooms(table('One ', ' Two'), { at: new Map([[0, 'wide']]), lost: [] });
  assert.deepEqual(places(placeRooms(table('One', 'Two'), saved)), [[0, 'wide']]);
});
