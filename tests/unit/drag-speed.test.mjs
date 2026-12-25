import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../helpers/ts.mjs';

const { dragSpeed } = await import('../../renderer/src/drag-speed.ts');
const PAGE = { top: 100, bottom: 700 };

test('the page goes on near its edges and past them, faster further out (#158)', () => {
  const down = [670, 685, 700, 730, 800, 2000].map((y) => dragSpeed(y, 300, PAGE));
  assert.ok(down.every((speed, i) => speed > 0 && (i === 0 || speed >= down[i - 1])), String(down));
  assert.equal(dragSpeed(1000, 300, PAGE), dragSpeed(5000, 300, PAGE));
  for (const y of [670, 685, 700, 730]) assert.equal(dragSpeed(800 - y, 500, PAGE), -dragSpeed(y, 300, PAGE));
});

test('it stays still in the middle, and for a line selected near an edge (#158)', () => {
  for (const y of [140, 400, 660]) assert.equal(dragSpeed(y, 400, PAGE), 0);
  assert.equal(dragSpeed(690, 685, PAGE), 0);
  assert.equal(dragSpeed(110, 115, PAGE), 0);
  assert.ok(dragSpeed(701, 695, PAGE) > 0);
});
