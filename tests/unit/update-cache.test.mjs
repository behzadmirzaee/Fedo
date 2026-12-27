// The installed app on Windows, with stand-ins for Electron and electron-updater.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Module, { createRequire } from 'node:module';

test('an update does not trust a block map left from an earlier version', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'fedo-update-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const cache = join(dir, 'fedo-updater');
  mkdirSync(cache);
  for (const name of ['Uninstall Fedo.exe', 'fedo-updater/current.blockmap', 'fedo-updater/installer.exe']) writeFileSync(join(dir, name), '');
  process.env.LOCALAPPDATA = dir;
  Object.defineProperty(process, 'platform', { value: 'win32' });
  Object.defineProperty(process, 'execPath', { value: join(dir, 'Fedo.exe') });

  const calls = {};
  const found = [];
  const standIns = {
    electron: {
      app: { getVersion: () => '3.8.0', isPackaged: true }, shell: {},
      BrowserWindow: { getAllWindows: () => [] }, ipcMain: { handle: (name, run) => { calls[name] = run; } },
    },
    'electron-updater': { autoUpdater: {
      on: () => {},
      checkForUpdates: async () => { found.push(['current.blockmap', 'installer.exe'].filter((name) => existsSync(join(cache, name)))); },
    } },
  };
  const load = Module._load;
  t.mock.method(Module, '_load', (name, ...rest) => standIns[name] ?? load(name, ...rest));
  createRequire(import.meta.url)('../../electron/updater.js');
  await calls['update:check']();
  assert.deepEqual(found, [['installer.exe']]);
});
