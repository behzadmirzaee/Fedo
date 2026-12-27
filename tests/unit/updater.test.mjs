// When Fedo looks for a new version. Electron and GitHub are stand-ins; the portable way of checking needs no installer.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import Module, { createRequire } from 'node:module';

const MINUTE = 60_000;
const calls = {};
const states = [];
const electron = {
  app: { getVersion: () => '3.8.0-beta.1', isPackaged: true },
  BrowserWindow: { getAllWindows: () => [{ isDestroyed: () => false, webContents: { send: (_channel, state) => states.push(state) } }] },
  ipcMain: { handle: (name, run) => { calls[name] = run; } },
  shell: {},
};
const load = Module._load;
Module._load = (name, ...rest) => (name === 'electron' ? electron : load(name, ...rest));
createRequire(import.meta.url)('../../electron/updater.js');
Module._load = load;

const settled = () => new Promise((done) => { setImmediate(done); });

test('a check that failed at the start is tried again soon, not hours later', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  let online = false;
  const fetched = t.mock.method(globalThis, 'fetch', async () => {
    if (!online) throw new Error('net::ERR_INTERNET_DISCONNECTED');
    return { ok: true, status: 200, json: async () => [{ tag_name: 'v3.8.0-beta.2' }] };
  });
  const pass = async (time) => { t.mock.timers.tick(time); await settled(); };

  calls['update:config'](null, { auto: true, beta: true });
  await pass(8000);
  assert.equal(states.at(-1).status, 'error');
  await pass(MINUTE);
  assert.equal(fetched.mock.callCount(), 2);
  online = true;
  await pass(5 * MINUTE);
  assert.equal(states.at(-1).status, 'available');
  assert.equal(states.at(-1).version, '3.8.0-beta.2');
  await pass(60 * MINUTE);
  assert.equal(fetched.mock.callCount(), 3);
});
