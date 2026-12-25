import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../helpers/ts.mjs';

const { submenuPlace } = await import('../../renderer/src/submenu-place.ts');
const SUBMENU = { width: 290, height: 180 };
const HEIGHT = 700;
/** a menu 320 px wide; the item it opens from is 34 px high */
const place = (left, width, dir, { itemTop = 200, height = HEIGHT } = {}) => submenuPlace({
  menu: { left, right: left + 320 }, item: { top: itemTop, bottom: itemTop + 34 }, submenu: SUBMENU, room: { width, height }, dir,
});

test('a submenu opens on the side the language reads towards, or on the other one when there is no room (#167)', () => {
  assert.deepEqual(place(400, 1280, 'ltr'), { left: 726, top: 194 });
  assert.deepEqual(place(400, 1280, 'rtl'), { left: 104, top: 194 });
  assert.equal(place(400, 900, 'ltr').left, 104);
  assert.equal(place(60, 1280, 'rtl').left, 386);
});

test('a submenu is never outside the window, however narrow that is (#167), and never over its own item (#171)', () => {
  for (const dir of ['ltr', 'rtl']) for (let width = 420; width <= 1400; width += 20) for (let menuLeft = 10; menuLeft + 320 <= width - 10; menuLeft += 30) for (const itemTop of [90, 200, 400, 640]) {
    const { left, top } = place(menuLeft, width, dir, { itemTop });
    const where = `${dir}, window ${width}, menu at ${menuLeft}, item at ${itemTop}: ${left}, ${top}`;
    assert.ok(left >= 8 && left + SUBMENU.width <= width - 8 && top >= 8 && top + SUBMENU.height <= HEIGHT - 8, where);
    const beside = left >= menuLeft + 320 || left + SUBMENU.width <= menuLeft;
    assert.ok(beside || top >= itemTop + 34 || top + SUBMENU.height <= itemTop, where);
  }
});

test('with no room on either side it goes where there is more of it, so less of the menu is covered (#171)', () => {
  assert.equal(place(282, 680, 'ltr').left, 8);
  assert.equal(place(10, 560, 'rtl').left, 262);
});

test('near the bottom of the window it moves up, and in a very low one its top stays in view (#171)', () => {
  assert.equal(place(400, 1280, 'ltr', { itemTop: 600 }).top, 512);
  assert.equal(place(400, 1280, 'ltr', { itemTop: 100, height: 150 }).top, 8);
});
