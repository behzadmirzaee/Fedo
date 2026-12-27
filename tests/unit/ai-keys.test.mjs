// Keys and the bot's token, locked with the key store of the system (#163).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { createKeys } = require('../../electron/ai-keys.js');

const base64 = (text) => Buffer.from(text).toString('base64');
const locked = (text, by = 'old') => ({ enc: true, v: base64(`${by}:${text}`) });

/** a key store whose locked text shows which of its own keys locked it; `store` changes how it behaves */
function start(t, saved) {
  const dir = mkdtempSync(join(tmpdir(), 'fedo-keys-'));
  t.after(() => { rmSync(dir, { recursive: true }); });
  const file = join(dir, 'ai-keys.json');
  if (saved) writeFileSync(file, JSON.stringify(saved));
  const store = { available: true, opens: true, own: 'old', beforeOpen: () => {} };
  const safeStorage = {
    isAsyncEncryptionAvailable: async () => store.available,
    encryptStringAsync: async (text) => Buffer.from(`${store.own}:${text}`),
    decryptStringAsync: async (bytes) => {
      await store.beforeOpen();
      if (!store.opens) throw new Error('temporarily unavailable');
      const [by, result] = bytes.toString().split(':');
      return { result, shouldReEncrypt: by !== store.own };
    },
  };
  const read = () => JSON.parse(readFileSync(file, 'utf8'));
  const keys = createKeys({ file: () => file, safeStorage });
  /** `save` of an emptied slot waits for every write before it */
  return { keys, store, read, settled: () => keys.set({ provider: 'oai', baseUrl: 'http://none' }, '') };
}

test('a key is locked in the file and opens again (#163)', async (t) => {
  const { keys, read } = start(t);
  await keys.set('gemini', 'g-key');
  assert.deepEqual(read(), { gemini: locked('g-key') });
  assert.equal(await keys.get('gemini'), 'g-key');
  assert.equal(await keys.get('anthropic'), '');
  await keys.set('gemini', '');
  assert.deepEqual(read(), {});
});

test('a key that does not open stays in the file, and opens later (#163)', async (t) => {
  const { keys, store, read, settled } = start(t, { gemini: locked('g-key') });
  store.opens = false;
  assert.equal(await keys.get('gemini'), '');
  await settled();
  assert.deepEqual(read(), { gemini: locked('g-key') });
  store.opens = true;
  assert.equal(await keys.get('gemini'), 'g-key');
});

test('a key is locked again when the system changed its own (#163)', async (t) => {
  const { keys, store, read, settled } = start(t, { gemini: locked('g-key'), anthropic: locked('a-key') });
  store.own = 'new';
  assert.equal(await keys.get('gemini'), 'g-key');
  await settled();
  assert.deepEqual(read(), { gemini: locked('g-key', 'new'), anthropic: locked('a-key') });
});

test('a key typed while the earlier one is being opened is not replaced by it (#163)', async (t) => {
  const { keys, store, read, settled } = start(t, { gemini: locked('g-key') });
  store.own = 'new';
  store.beforeOpen = () => keys.set('gemini', 'typed');
  await keys.get('gemini');
  await settled();
  assert.deepEqual(read(), { gemini: locked('typed', 'new') });
});

test('without a key store the key is kept as before (#163)', async (t) => {
  const { keys, store, read } = start(t);
  store.available = false;
  await keys.set('anthropic', 'a-key');
  assert.deepEqual(read(), { anthropic: { enc: false, v: base64('a-key') } });
  assert.equal(await keys.get('anthropic'), 'a-key');
});

test('the single key of earlier versions goes to the first service it is used with, and to no other', async (t) => {
  const { keys, settled } = start(t, { oai: locked('o-key') });
  assert.equal(await keys.get({ provider: 'oai', baseUrl: 'https://one.example/v1' }), 'o-key');
  assert.equal(await keys.get({ provider: 'oai', baseUrl: 'https://two.example/v1' }), '');
  assert.equal(await keys.get({ provider: 'oai', baseUrl: 'http://localhost:11434/v1' }), 'local');
  await settled(); // the move is still being written, and the folder goes when the test ends
});
