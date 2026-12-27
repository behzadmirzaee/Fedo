import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../helpers/ts.mjs';

const { memoryKey } = await import('../../renderer/src/file-names.ts');
const { withLock, withNewName } = await import('../../renderer/src/safe-mode-memory.ts');

test('safe mode is remembered by the file, or by the id in Telegram (#192)', () => {
  assert.equal(memoryKey({ path: 'C:\\Docs\\A.md', telegramId: 'x' }), 'c:/docs/a.md');
  assert.equal(memoryKey({ path: null, telegramId: 'x' }), 'telegram:x');
  assert.equal(memoryKey({ path: null }), null);
});

test('a name is there once, the newest last, and goes when safe mode is turned off', () => {
  assert.deepEqual(withLock(['a', 'b'], 'a', true), ['b', 'a']);
  assert.deepEqual(withLock(['a', 'b'], 'a', false), ['b']);
  assert.deepEqual(withLock(['a'], null, true), ['a']);
  const full = Array.from({ length: 500 }, (_, i) => String(i));
  assert.deepEqual(withLock(full, 'new', true), [...full.slice(1), 'new']);
});

test('a renamed document takes safe mode along, and a saved copy leaves the first file as it was (#209)', () => {
  assert.deepEqual(withNewName(['/a.md', '/b.md'], '/a.md', { path: '/c.md', locked: true }), ['/b.md', '/c.md']);
  assert.deepEqual(withNewName(['/a.md'], null, { path: '/c.md', locked: true }), ['/a.md', '/c.md']);
  assert.deepEqual(withNewName(['/a.md'], '/a.md', { path: '/A.md', locked: true }), ['/a.md']);
});

test('an unlocked document does not take over what was remembered for its new name (#209)', () => {
  assert.deepEqual(withNewName(['/a.md', '/c.md'], '/b.md', { path: '/c.md' }), ['/a.md']);
});
