import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../helpers/ts.mjs';

const { cutLong, linesOf, translateAll } = await import('../../renderer/src/translate-pieces.ts');
const always = () => true;
/** a translator that writes in capitals */
const loud = (log = []) => async (text) => { log.push(text); return { ok: true, text: text.toUpperCase(), src: 'en', alts: [] }; };

test('a long text is cut between sentences and nothing of it is lost (#146)', () => {
  const text = Array.from({ length: 200 }, (_, i) => `This is sentence number ${i}.`).join(' ');
  const parts = cutLong(text, 500);
  assert.ok(parts.every((part) => part.length <= 500 && part.endsWith('.')));
  assert.equal(parts.join(' '), text);
  assert.equal(cutLong('x'.repeat(1200), 500).join(''), 'x'.repeat(1200));
});
test('short texts share a request, long ones get their own (#146)', async () => {
  const log = [];
  const texts = ['one', 'two', 'x'.repeat(90), 'three'];
  const { texts: back } = await translateAll(texts, loud(log), always, 100);
  assert.deepEqual(back, texts.map((text) => text.toUpperCase()));
  assert.equal(log.length, 2);
  assert.ok(log.every((text) => text.length <= 100));
});
test('when lines do not come back one for one, each still lands in its place (#146)', async () => {
  const joins = async (text) => ({ ok: true, text: text.replace(/\n/g, ' ').toUpperCase(), src: 'en' });
  assert.deepEqual((await translateAll(['a b', 'c', 'd e f'], joins, always, 100)).texts, ['A B', 'C', 'D E F']);
});
test('one failure fails all, and a stop ends the work (#146)', async () => {
  let n = 0;
  const breaks = async () => (++n < 2 ? { ok: true, text: 'A', src: 'en' } : { ok: false, offline: true });
  assert.deepEqual(await translateAll(['a'.repeat(80), 'b'.repeat(80)], breaks, always, 100), { ok: false, offline: true, texts: [] });
  const log = [];
  assert.equal(await translateAll(['a'.repeat(80), 'b'.repeat(80)], loud(log), () => false, 100), null);
  assert.equal(log.length, 1);
});
test('pieces of one paragraph stay on one line', () => {
  assert.deepEqual(linesOf([{ block: 0 }, { block: 0 }, { block: 1 }], ['a', 'b', 'c']), ['a b', 'c']);
});
