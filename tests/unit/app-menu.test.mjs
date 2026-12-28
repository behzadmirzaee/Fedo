import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const { menuTemplate } = createRequire(import.meta.url)('../../electron/app-menu.js');

const rows = (en, press = () => {}) => menuTemplate({ en, press }).flatMap((menu) => menu.submenu).filter((row) => row.type !== 'separator');

test('the menu bar of macOS has what the system only takes from there', () => {
  const roles = rows(true).map((row) => row.role).filter(Boolean);
  for (const role of ['undo', 'redo', 'cut', 'copy', 'paste', 'selectAll', 'hide', 'quit', 'minimize']) assert.ok(roles.includes(role), role);
});

test('no two rows of the menu bar share a shortcut', () => {
  const keys = rows(true).map((row) => row.accelerator).filter(Boolean);
  assert.deepEqual(keys, [...new Set(keys)]);
});

test('a command of Fedo presses its own shortcut in the page', () => {
  const pressed = [];
  const row = rows(true, (keys) => pressed.push(keys)).find(({ label }) => label === 'Save As…');
  assert.equal(row.accelerator, 'Shift+Command+S');
  row.click();
  assert.deepEqual(pressed, [{ keyCode: 'S', modifiers: ['shift', 'meta'] }]);
});

test('every row has a name in both languages', () => {
  const persian = rows(false);
  rows(true).forEach((row, i) => {
    assert.ok(row.label && persian[i].label);
    assert.notEqual(row.label, persian[i].label);
  });
});
