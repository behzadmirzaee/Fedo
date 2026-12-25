import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../helpers/ts.mjs';

const { cutLong, isMostlyPersian, linesOf, translateAll } = await import('../../renderer/src/translate-pieces.ts');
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
  const { texts: back } = await translateAll(texts, { ask: loud(log), goOn: always, max: 100 });
  assert.deepEqual(back, texts.map((text) => text.toUpperCase()));
  assert.equal(log.length, 2);
  assert.ok(log.every((text) => text.length <= 100));
});
test('when lines do not come back one for one, each still lands in its place (#146)', async () => {
  const joins = async (text) => ({ ok: true, text: text.replace(/\n/g, ' ').toUpperCase(), src: 'en' });
  assert.deepEqual((await translateAll(['a b', 'c', 'd e f'], { ask: joins, goOn: always, max: 100 })).texts, ['A B', 'C', 'D E F']);
});
test('one failure fails all, and a stop ends the work (#146)', async () => {
  let n = 0;
  const breaks = async () => (++n < 2 ? { ok: true, text: 'A', src: 'en' } : { ok: false, offline: true });
  assert.deepEqual(await translateAll(['a'.repeat(80), 'b'.repeat(80)], { ask: breaks, goOn: always, max: 100 }), { ok: false, offline: true, texts: [] });
  const log = [];
  assert.equal(await translateAll(['a'.repeat(80), 'b'.repeat(80)], { ask: loud(log), goOn: () => false, max: 100 }), null);
  assert.equal(log.length, 1);
});
test('pieces of one paragraph stay on one line', () => {
  assert.deepEqual(linesOf([{ block: 0 }, { block: 0 }, { block: 1 }], ['a', 'b', 'c']), ['a b', 'c']);
});

test('the language of a text is the one most of its letters are in (#159)', () => {
  for (const text of ['سلام', 'این متن فارسی است و React دارد', 'ab سل']) assert.equal(isMostlyPersian([text]), true, text);
  for (const text of ['hello', 'The word سلام means hello', '123', '', 'Привет мир', '你好']) assert.equal(isMostlyPersian([text]), false, text);
  assert.equal(isMostlyPersian(['این یک پاراگراف فارسی است', 'This is a much longer English paragraph after it.']), false);
});

/** like Google: one language for each request, and a text already in the target language comes back as it was, a little changed */
const oneLanguage = (target, log) => async (text) => {
  const src = isMostlyPersian([text]) ? 'fa' : 'en';
  log.push([src, text]);
  return { ok: true, src, text: src === target ? text.replaceAll('‌', ' ') : text.split('\n').map((line) => `${target}:${line}`).join('\n') };
};
test('Persian and English paragraphs do not share a request, and keep their places (#159)', async () => {
  const texts = ['یک پاراگراف نیم‌فاصله‌دار', 'one English line', 'دومی', 'two English lines', 'three of them'];
  const log = [];
  const found = [];
  const { texts: back, src } = await translateAll(texts, { ask: oneLanguage('fa', log), goOn: (first) => { found.push(first); return true; }, max: 100, target: 'fa' });
  assert.deepEqual(back, [texts[0], 'fa:one English line', texts[2], 'fa:two English lines', 'fa:three of them']);
  assert.equal(src, 'en');
  assert.deepEqual(found, ['en', 'en'], 'the direction follows most of the text');
  assert.deepEqual(log.map(([language]) => language), ['en', 'fa']);
});
