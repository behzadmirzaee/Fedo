import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../helpers/ts.mjs';

const { isMacMenuKey } = await import('../../renderer/src/mac-keys.ts');

const key = (code, ...held) => ({ code, metaKey: held.includes('meta'), ctrlKey: held.includes('ctrl'), shiftKey: held.includes('shift') });

test('⌘Q, ⌘H, ⌘M and the ⌃⌘ keys are left to macOS', () => {
  for (const code of ['KeyQ', 'KeyH', 'KeyM']) assert.equal(isMacMenuKey(key(code, 'meta'), true), true);
  assert.equal(isMacMenuKey(key('KeyF', 'ctrl', 'meta'), true), true);
});

test('the shortcuts of Fedo stay with the page', () => {
  assert.equal(isMacMenuKey(key('KeyF', 'meta'), true), false);
  assert.equal(isMacMenuKey(key('KeyH', 'meta', 'shift'), true), false);
  assert.equal(isMacMenuKey(key('KeyH', 'ctrl'), true), false);
});

test('nothing changes on other systems', () => {
  assert.equal(isMacMenuKey(key('KeyH', 'meta'), false), false);
});
