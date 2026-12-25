// Autosave does not fill the versions (#132).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { until, wait, withFedo } from '../helpers/app.mjs';

const kinds = (fedo) => fedo.page.evaluate((path) => window.api.historyList(path).then((list) => list.map((version) => version.kind)), fedo.path('a.md'));

test('a few minutes of writing with autosave add no pile of versions (#132)', withFedo({ files: { 'a.md': 'text\n' }, settings: { autosave: true } }, async (fedo) => {
  await fedo.caretInFirst();
  for (const word of [' one', ' two', ' three']) {
    await fedo.type(word);
    assert.ok(await until(() => fedo.read('a.md').includes(word)), word);
  }
  await wait(300);
  assert.deepEqual(await kinds(fedo), ['open']);
  // a save by hand always makes one
  await fedo.type(' four');
  await wait(300);
  await fedo.save();
  await until(async () => (await kinds(fedo)).length === 2);
  assert.deepEqual(await kinds(fedo), ['save', 'open']);
}));
test('closing right after autosave keeps the last text as a version (#132)', withFedo({ files: { 'a.md': 'text\n', 'b.md': 'b\n' }, settings: { autosave: true } }, async (fedo) => {
  await fedo.open('a.md');
  await fedo.caretInFirst();
  await fedo.type(' one');
  await until(() => fedo.read('a.md').includes(' one'));
  await wait(300);
  await fedo.key('Control+w');
  assert.ok(await until(async () => (await kinds(fedo)).length === 2));
  assert.deepEqual(await kinds(fedo), ['auto', 'open']);
}));
