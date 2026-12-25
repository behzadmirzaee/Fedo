import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../helpers/ts.mjs';

const { submenuLeft } = await import('../../renderer/src/submenu-place.ts');
const MENU = { left: 400, right: 720 };

test('a submenu opens on the side the language reads towards, or on the other one when there is no room (#167)', () => {
  assert.equal(submenuLeft(MENU, 290, 1280, 'ltr'), 726);
  assert.equal(submenuLeft(MENU, 290, 1280, 'rtl'), 104);
  assert.equal(submenuLeft(MENU, 290, 900, 'ltr'), 104);
  assert.equal(submenuLeft({ left: 60, right: 380 }, 290, 1280, 'rtl'), 386);
});

test('a submenu is never outside the window, however narrow that is (#167)', () => {
  for (const dir of ['ltr', 'rtl']) {
    for (let width = 420; width <= 1400; width += 20) {
      for (let left = 10; left + 320 <= width - 10; left += 30) {
        const x = submenuLeft({ left, right: left + 320 }, 290, width, dir);
        assert.ok(x >= 8 && x + 290 <= width - 8, `${dir}, window ${width}, menu at ${left}: ${x}`);
      }
    }
  }
});
