// When Fedo looks for a new version. Electron and GitHub are stand-ins; the portable way of checking needs no installer.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import Module, { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const MINUTE = 60_000;
const calls = {};
const states = [];
const electron = {
  app: { getVersion: () => '3.8.0-beta.1', isPackaged: true },
  BrowserWindow: { getAllWindows: () => [{ isDestroyed: () => false, removeAllListeners() {}, webContents: { send: (_channel, state) => states.push(state) } }] },
  ipcMain: { handle: (name, run) => { calls[name] = run; } },
  shell: {},
};
/** electron-updater, which Fedo loads at the first check of an installed app */
const autoUpdater = Object.assign(new EventEmitter(), {
  checks: 0,
  async checkForUpdates() { this.checks += 1; this.emit('checking-for-update'); this.emit('update-available', { version: '3.9.0' }); },
  async downloadUpdate() { this.emit('update-downloaded', { version: '3.9.0' }); },
  quitAndInstall() {},
});
const standIns = { electron, 'electron-updater': { autoUpdater } };
const load = Module._load;
Module._load = (name, ...rest) => standIns[name] ?? load(name, ...rest);

/** each test starts Fedo afresh: timers left from the one before would stop the new ones */
function startFedo() {
  const require = createRequire(import.meta.url);
  delete require.cache[require.resolve('../../electron/updater.js')];
  require('../../electron/updater.js');
}

const settled = () => new Promise((done) => { setImmediate(done); });

test('a check that failed at the start is tried again soon, not hours later', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  startFedo();
  let online = false;
  const fetched = t.mock.method(globalThis, 'fetch', async () => {
    if (!online) throw new Error('net::ERR_INTERNET_DISCONNECTED');
    return { ok: true, status: 200, json: async () => [{ tag_name: 'v3.8.0-beta.2', assets: [{ name: 'Fedo-3.8.0-beta.2-mac-arm64.dmg' }] }] };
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

/** @param {string} value the system Fedo believes it runs on until the test ends */
function onSystem(t, value) {
  const { platform } = process;
  Object.defineProperty(process, 'platform', { value });
  t.after(() => { Object.defineProperty(process, 'platform', { value: platform }); });
}

test('on a Mac a release without a file for the Mac is no news', async (t) => {
  onSystem(t, 'darwin');
  startFedo();
  const releases = [
    { tag_name: 'v3.9.0', assets: [{ name: 'Fedo-Setup-3.9.0.exe' }] },
    { tag_name: 'v3.8.0', assets: [{ name: 'Fedo-Setup-3.8.0.exe' }, { name: 'Fedo-3.8.0-mac-arm64.dmg' }] },
  ];
  t.mock.method(globalThis, 'fetch', async (address) => ({ ok: true, status: 200, json: async () => (address.endsWith('/latest') ? releases[0] : releases) }));
  await calls['update:check']();
  assert.equal(states.at(-1).status, 'none');
  calls['update:config'](null, { auto: false, beta: true });
  await calls['update:check']();
  assert.equal(states.at(-1).status, 'available');
  assert.equal(states.at(-1).version, '3.8.0');
});

/** Fedo as its Windows installer leaves it: the uninstaller stands next to the app */
function asInstalled(t) {
  const dir = mkdtempSync(join(tmpdir(), 'fedo-installed-'));
  writeFileSync(join(dir, 'Uninstall Fedo.exe'), '');
  const { execPath } = process;
  onSystem(t, 'win32');
  process.execPath = join(dir, 'Fedo.exe');
  t.after(() => {
    process.execPath = execPath;
    rmSync(dir, { recursive: true, force: true });
  });
}

test('an update that is ready to install stays ready when the next check comes (#208)', async (t) => {
  asInstalled(t);
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  startFedo();
  calls['update:config'](null, { auto: true });
  await calls['update:check']();
  await calls['update:download']();
  assert.equal(states.at(-1).status, 'downloaded');

  const checks = autoUpdater.checks;
  t.mock.timers.tick(6 * 60 * MINUTE);
  await settled();
  assert.equal(states.at(-1).status, 'downloaded');
  assert.equal(autoUpdater.checks, checks);
  assert.equal(calls['update:install'](), true);
});
