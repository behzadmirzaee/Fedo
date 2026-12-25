// Watching open files (#137).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs, { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';

const { setupWatching } = createRequire(import.meta.url)('../../electron/watch-files.js');
const wait = (ms) => new Promise((done) => { setTimeout(done, ms); });

test('an error of a watcher is no crash, and the file is watched again when it is back (#137)', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'fedo-watch-'));
  const file = join(dir, 'a.md');
  writeFileSync(file, 'one');
  const made = [];
  const { watch } = fs;
  t.mock.method(fs, 'watch', (...args) => { const watcher = watch(...args); made.push(watcher); return watcher; });
  const calls = {};
  const changed = [];
  const { release, watched } = setupWatching({ ipcMain: { handle: (name, run) => { calls[name] = run; } }, changed: (name) => changed.push(name), times: { first: 40, longest: 80 } });
  const from = (id) => ({ sender: { id } });
  calls['file:watch'](from(1), file);
  calls['file:watch'](from(2), file);
  made[0].emit('error', Object.assign(new Error('EPERM: operation not permitted, watch'), { code: 'EPERM' }));
  rmSync(file);
  await wait(200);
  assert.equal(made.length, 1);
  writeFileSync(file, 'two');
  await wait(200);
  assert.equal(made.length, 2);
  assert.deepEqual(changed, [file]);
  changed.length = 0;
  writeFileSync(file, 'three');
  await wait(450);
  assert.deepEqual(changed, [file]);
  release(1);
  assert.deepEqual(watched(), [file]);
  release(2);
  assert.deepEqual(watched(), []);
  calls['file:watch'](from(3), join(dir, 'later.md')); // not there yet
  mkdirSync(join(dir, 'x'));
  calls['file:unwatch'](from(3), join(dir, 'later.md'));
  assert.deepEqual(watched(), []);
  rmSync(dir, { recursive: true });
});
