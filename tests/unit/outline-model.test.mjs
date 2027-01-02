// What the outline makes of a document's headings: its title, main headings and the subheadings under each.
import { test } from 'node:test';
import assert from 'node:assert/strict';
const { outlineModel } = await import('../../renderer/src/outline-model.ts');

const shape = (...levels) => outlineModel(levels.map((level, i) => ({ level, text: `h${i}` }))).map(({ kind, parent, depth }) => [kind, parent, depth]);
const MAIN = ['main', -1, 0];

test('a single H1 at the top is the title, and deeper headings belong to the main one above them', () => {
  assert.deepEqual(shape(1, 2, 3, 5, 2), [['title', -1, 0], MAIN, ['sub', 1, 1], ['sub', 1, 3], MAIN]);
  assert.deepEqual(shape(1, 2, 1), [MAIN, ['sub', 0, 1], MAIN], 'two H1s are main headings');
  assert.deepEqual(shape(1), [MAIN], 'an only heading is no title');
  assert.deepEqual(shape(), []);
});

test('the shallowest level is the main one, and a deeper heading before it stands by itself', () => {
  assert.deepEqual(shape(3, 2, 6), [MAIN, MAIN, ['sub', 1, 4]]);
  assert.deepEqual(shape(1, 4, 2), [['title', -1, 0], MAIN, MAIN]);
});
