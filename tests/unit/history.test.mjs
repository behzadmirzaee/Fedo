// Versions: none is lost to another (#135), and old ones are not pushed out by a few minutes of writing (#132).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync, rmSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';

const { leastMissed, setupHistory } = createRequire(import.meta.url)('../../electron/history.js');
const MINUTE = 60000, HOUR = 60 * MINUTE, DAY = 24 * HOUR;

function start() {
  const root = mkdtempSync(join(tmpdir(), 'fedo-history-'));
  const calls = {};
  setupHistory({
    ipcMain: { handle: (name, run) => { calls[name] = (...args) => run(null, ...args); } }, root: () => root,
    readJSON: async (file, otherwise) => { try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return otherwise; } },
    writeJSON: async (file, data) => { await new Promise((done) => { setTimeout(done, 2); }); mkdirSync(join(file, '..'), { recursive: true }); writeFileSync(file, JSON.stringify(data)); },
  });
  return { root, calls, end: () => { rmSync(root, { recursive: true, force: true }); } };
}

test('versions added at the same time are all there (#135)', async () => {
  const { root, calls, end } = start();
  await Promise.all(Array.from({ length: 6 }, (_, i) => calls['history:add']('/a.md', `text ${i}`, 'save')));
  const list = await calls['history:list']('/a.md');
  assert.deepEqual(list.map((version) => version.size), Array(6).fill(6));
  assert.equal(await calls['history:read']('/a.md', list[0].id), 'text 5');
  await Promise.all([calls['history:label']('/a.md', list[0].id, 'mine'), calls['history:delete']('/a.md', list[1].id), calls['history:add']('/a.md', 'new', 'save')]);
  const after = await calls['history:list']('/a.md');
  assert.deepEqual(after.map((version) => version.label), ['', 'mine', '', '', '', '']);
  assert.equal(readdirSync(join(root, readdirSync(root)[0])).filter((name) => name.endsWith('.md')).length, 6);
  end();
});
test('the same text twice is one version, and a move takes the versions along', async () => {
  const { calls, end } = start();
  await calls['history:add']('draft:x', 'one', 'auto');
  assert.equal((await calls['history:add']('draft:x', 'one', 'auto')).skipped, true);
  await calls['history:add']('/b.md', 'other', 'open');
  await calls['history:move']('draft:x', '/b.md');
  assert.equal((await calls['history:list']('/b.md')).length, 2);
  assert.equal((await calls['history:list']('draft:x')).length, 0);
  end();
});

/** writes versions as time goes by and keeps at most 300 of them */
function keep(times) {
  const versions = [];
  for (const [time, kind, label = ''] of times) {
    versions.push({ time, kind, label });
    while (versions.length > 300) versions.splice(leastMissed(versions, time), 1);
  }
  return versions;
}
test('a long session leaves yesterday, last week and the first version (#132)', () => {
  const now = Date.now();
  const times = [];
  for (let day = 60; day > 0; day--) for (let hour = 0; hour < 8; hour++) times.push([now - day * DAY + hour * HOUR, 'save']);
  times.push([now - 20 * MINUTE - 1000, 'open']);
  for (let second = 20 * 60; second > 0; second -= 2) times.push([now - second * 1000, 'auto']);
  const versions = keep(times);
  assert.equal(versions.length, 300);
  const within = (from, to) => versions.filter(({ time }) => now - time > from && now - time <= to).length;
  assert.equal(versions[0].time, times[0][0]);
  assert.ok(within(12 * HOUR, DAY + HOUR) >= 5, `yesterday ${within(12 * HOUR, DAY + HOUR)}`);
  for (let day = 2; day <= 20; day++) assert.ok(within((day - 0.7) * DAY, (day + 0.1) * DAY) >= 1, `day ${day}`);
  assert.ok(versions.some(({ kind }) => kind === 'open'));
  assert.ok(within(0, MINUTE) >= 5);
});
test('a version with a name stays whatever comes after (#132)', () => {
  const now = Date.now();
  const versions = keep([[now - DAY, 'open'], [now - 2 * HOUR, 'manual', 'mine'], ...Array.from({ length: 900 }, (_, i) => [now - (900 - i) * 1000, 'auto'])]);
  assert.ok(versions.some(({ label }) => label === 'mine'));
  assert.equal(versions.at(-1).time, now - 1000);
});
