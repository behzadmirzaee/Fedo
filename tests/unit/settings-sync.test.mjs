// Two windows and one settings file (#125).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import '../helpers/ts.mjs';

const { merge, setupSettings } = createRequire(import.meta.url)('../../electron/settings-store.js');
const { SettingsSync } = await import('../../renderer/src/settings-sync.ts');
const copy = (value) => JSON.parse(JSON.stringify(value));
const DEFAULTS = { fontSize: 17, theme: 'light', recent: [], locked: [], positions: {}, sidebar: true, draftMeta: undefined };

/** windows on one file; `news` of a window reach it only when the test says so */
function desk(disk) {
  const shared = { now: copy(disk) };
  const all = [];
  const open = () => {
    const window = { settings: { ...DEFAULTS, ...copy(shared.now) }, news: [] };
    window.sync = new SettingsSync(copy(shared.now), DEFAULTS);
    window.send = () => window.sync.send(window.settings, async (change) => {
      const { next, changed } = merge(shared.now, copy(change));
      shared.now = copy(next);
      for (const other of all) if (other !== window) other.news.push(Object.fromEntries(changed.map((key) => [key, copy(next[key])])));
    });
    window.hear = () => window.news.splice(0).map((news) => window.sync.take(window.settings, news));
    all.push(window);
    return window;
  };
  return { shared, open };
}

test('an old copy never brings a setting back (#125)', async () => {
  const { shared, open } = desk({ fontSize: 17 });
  const [one, two] = [open(), open()];
  one.settings.fontSize = 14;
  await one.send();
  two.settings.recent = [{ path: 'C:\\a.md', time: 5 }];
  await two.send();
  assert.equal(shared.now.fontSize, 14);
  const [heard] = two.hear();
  assert.ok(heard.toShow.includes('fontSize'));
  assert.equal(two.settings.fontSize, 14);
});
test('both windows keep what they added to a list (#125)', async () => {
  const { shared, open } = desk({ recent: [{ path: 'old.md', time: 1 }], locked: ['x'], positions: { x: 1 } });
  const [one, two] = [open(), open()];
  one.settings.recent = [{ path: 'one.md', time: 10 }, ...one.settings.recent];
  one.settings.positions = { ...one.settings.positions, one: 1 };
  one.settings.locked = [...one.settings.locked, 'one'];
  two.settings.recent = [{ path: 'two.md', time: 20 }, ...two.settings.recent];
  two.settings.positions = { two: 2 };
  two.settings.locked = ['two'];
  await one.send();
  await two.send();
  assert.deepEqual(shared.now.recent.map((file) => file.path), ['two.md', 'one.md', 'old.md']);
  assert.deepEqual(shared.now.positions, { one: 1, two: 2 });
  assert.deepEqual(shared.now.locked, ['one', 'two']);
});
test('a file opened again is once in the list, whatever its slashes (#125)', () => {
  const { next } = merge({ recent: [{ path: 'C:\\A.md', time: 1 }] }, { entries: { recent: { put: [['c:/a.md', { path: 'C:/a.md', time: 9 }]], drop: [] } } });
  assert.deepEqual(next.recent, [{ path: 'C:/a.md', time: 9 }]);
});
test('each window keeps its own sidebar while it is open (#125)', async () => {
  const { shared, open } = desk({ sidebar: true });
  const [one, two] = [open(), open()];
  one.settings.sidebar = false;
  await one.send();
  two.hear();
  two.settings.theme = 'dark';
  await two.send();
  assert.equal(two.settings.sidebar, true);
  assert.deepEqual([shared.now.sidebar, shared.now.theme], [false, 'dark']);
});
test('defaults fill the file once and replace nothing (#125)', () => {
  assert.deepEqual(merge({ theme: 'dark' }, { fill: { theme: 'light', fontSize: 17 } }).next, { theme: 'dark', fontSize: 17 });
});
test('what could not be written goes along next time, and an unreadable file loses nothing (#125)', async () => {
  const handlers = {};
  let disk = { theme: 'dark', fontSize: 17 };
  let broken = false;
  setupSettings({ ipcMain: { handle: (name, run) => { handlers[name] = run; } }, windows: () => [],
    read: async (otherwise) => disk ?? otherwise, write: async (next) => { if (broken) throw new Error('ENOSPC'); disk = copy(next); } });
  const settings = { ...DEFAULTS, ...disk };
  const sync = new SettingsSync(copy(disk), DEFAULTS);
  const post = (change) => handlers['settings:change']({ sender: null }, copy(change));
  settings.fontSize = 14;
  broken = true;
  await assert.rejects(sync.send(settings, post));
  broken = false;
  await sync.send(settings, post);
  assert.equal(disk.fontSize, 14);
  disk = null; // damaged from outside
  settings.fontSize = 15;
  await sync.send(settings, post);
  assert.deepEqual([disk.fontSize, disk.theme], [15, 'dark']);
});
