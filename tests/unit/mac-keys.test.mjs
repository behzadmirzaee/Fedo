import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../helpers/ts.mjs';

const { isMacMenuKey, keysHere, shortcutText } = await import('../../renderer/src/mac-keys.ts');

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

test('a shortcut is shown with the signs of the Mac, in its order', () => {
  assert.deepEqual(keysHere('Ctrl+Shift+O', true), ['⇧', '⌘', 'O']);
  assert.deepEqual(keysHere('Ctrl+-', true), ['⌘', '-']);
  assert.deepEqual(keysHere('Alt+Double-click', true), ['⌥', 'Double-click']);
  assert.equal(shortcutText('Ctrl+Alt+S', true), '⌥⌘S');
});

test('shortcuts with other keys on a Mac are shown with those', () => {
  assert.equal(shortcutText('Ctrl+H', true), '⌥⌘F');
  assert.equal(shortcutText('F11', true), '⌃⌘F');
  assert.equal(shortcutText('Ctrl+Shift+3', true), '⇧⌘2');
  assert.equal(shortcutText('Ctrl+Tab', true), '⌃Tab');
});

test('elsewhere a shortcut stays as it is written', () => {
  assert.deepEqual(keysHere('Ctrl+Shift+O', false), ['Ctrl', 'Shift', 'O']);
  assert.equal(shortcutText('Ctrl+Alt+S', false), 'Ctrl+Alt+S');
});
