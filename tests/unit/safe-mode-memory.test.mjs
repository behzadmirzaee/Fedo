import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../helpers/ts.mjs';

const { lockKey, withLock } = await import('../../renderer/src/safe-mode-memory.ts');

test('safe mode is remembered by the file, or by the id in Telegram (#192)', () => {
  assert.equal(lockKey({ path: 'C:\\Docs\\A.md', telegramId: 'x' }), 'c:/docs/a.md');
  assert.equal(lockKey({ path: null, telegramId: 'x' }), 'telegram:x');
  assert.equal(lockKey({ path: null }), null);
});

test('a name is there once, the newest last, and goes when safe mode is turned off', () => {
  assert.deepEqual(withLock(['a', 'b'], 'a', true), ['b', 'a']);
  assert.deepEqual(withLock(['a', 'b'], 'a', false), ['b']);
  assert.deepEqual(withLock(['a'], null, true), ['a']);
  const full = Array.from({ length: 500 }, (_, i) => String(i));
  assert.deepEqual(withLock(full, 'new', true), [...full.slice(1), 'new']);
});
