// One document with a picture that cannot be read does not hold the others up (#134).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { createQueue } = require('../../electron/telegram/queue.js');
const { pack } = require('../../electron/telegram/bundle.js');

function start(t, bundle) {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const sent = [];
  const state = { files: Object.fromEntries(['one', 'two', 'three'].map((id) => [id, { path: `/${id}.md`, pending: 1 }])) };
  const api = { sendDocument: async (_chat, doc) => { sent.push(doc.name); return { message_id: sent.length, document: { file_id: 'f' } }; } };
  const queue = createQueue({ state, target: () => ({ api, chatId: 1, to: 'x' }), readFile: async (path) => Buffer.from(path), bundle, changed: () => {}, failed: () => {} });
  queue.retryNow();
  const pass = async (seconds) => { for (let i = 0; i < seconds * 10; i++) { t.mock.timers.tick(100); for (let k = 0; k < 12; k++) await Promise.resolve(); } };
  return { sent, state, queue, pass };
}

test('a document whose bundle fails waits by itself, and is marked after a few tries (#134)', async (t) => {
  const { sent, state, queue, pass } = start(t, async (file) => { if (file.path === '/one.md') throw new Error('unexpected'); return null; });
  await pass(5);
  assert.deepEqual(sent, ['two.md', 'three.md']);
  assert.deepEqual([queue.status().offline, queue.status().waiting], [false, 1]);
  await pass(200);
  assert.deepEqual([state.files.one.error, state.files.one.pending], ['bad', 0]);
  assert.equal(sent.length, 2);
});
test('Fedo closing while pictures are made ready is no mark on the document (#134)', async (t) => {
  const { state, pass } = start(t, async () => { throw new Error('closed'); });
  await pass(2);
  assert.ok(Object.values(state.files).every((file) => file.pending === 1 && !file.error));
});

for (const code of ['EBUSY', 'EACCES', 'EIO']) {
  test(`a document goes without the picture that gives ${code} (#134)`, async () => {
    const dir = mkdtempSync(join(tmpdir(), 'fedo-pack-'));
    writeFileSync(join(dir, 'bad.png'), 'x');
    writeFileSync(join(dir, 'good.png'), 'y');
    const shrink = async (file) => { if (file.endsWith('bad.png')) throw Object.assign(new Error(code), { code }); return { bytes: Buffer.from('y'), ext: '.png', small: false }; };
    const bundle = await pack({ md: '![](bad.png)\n\n![](good.png)\n', name: 'a.md', folder: dir, shrink });
    assert.deepEqual(bundle.skipped, [{ name: 'bad.png', why: 'unreadable' }]);
    assert.deepEqual(bundle.images.map((image) => image.name), ['images/good.png']);
    await assert.rejects(pack({ md: '![](good.png)\n', name: 'a.md', folder: dir, shrink: async () => { throw new Error('closed'); } }), /closed/);
    rmSync(dir, { recursive: true });
  });
}
