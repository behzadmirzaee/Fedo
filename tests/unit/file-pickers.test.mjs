import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const { setupFilePickers } = createRequire(import.meta.url)('../../electron/file-pickers.js');

/** the system's windows, answered by `choose`, and what they were asked to show */
function world(choose, { kept = {}, otherwise = [] } = {}) {
  const shown = [];
  const answer = (_win, options) => {
    shown.push(options.defaultPath);
    const path = choose(options);
    return Promise.resolve(path ? { canceled: false, filePaths: [path], filePath: path } : { canceled: true, filePaths: [], filePath: '' });
  };
  const pickers = setupFilePickers({
    dialog: { showOpenDialog: answer, showSaveDialog: answer },
    read: async () => kept, write: async (next) => { Object.assign(kept, next); }, otherwise: async () => otherwise,
  });
  return { pickers, shown, kept };
}
const inFolders = (run) => async () => {
  const root = mkdtempSync(join(tmpdir(), 'fedo-pick-'));
  for (const name of ['one', 'two', 'documents']) mkdirSync(join(root, name));
  try { await run((...parts) => join(root, ...parts)); } finally { rmSync(root, { recursive: true, force: true }); }
};

test('every window starts in the folder used last, also after a restart (#130)', inFolders(async (at) => {
  let next = at('one', 'a.md');
  const { pickers, shown, kept } = world(() => next, { otherwise: [undefined, at('documents')] });
  await pickers.open(null, {});
  next = at('two', 'b.html');
  await pickers.save(null, { defaultPath: 'b.html' });
  next = null; // cancelled: nothing changes
  await pickers.open(null, {});
  await pickers.open(null, {});
  assert.deepEqual(shown, [at('documents'), at('one', 'b.html'), at('two'), at('two')]);
  const later = world(() => null, { kept });
  await later.pickers.open(null, {});
  assert.deepEqual(later.shown, [at('two')]);
}));

test('a place that was given is kept, and a folder that is gone is not used (#130)', inFolders(async (at) => {
  const { pickers, shown } = world(() => null, { kept: { folder: at('gone') }, otherwise: [at('gone too'), at('documents')] });
  await pickers.save(null, { defaultPath: at('one', 'a.pdf') });
  await pickers.save(null, { defaultPath: 'a.pdf' });
  await pickers.open(null, {});
  assert.deepEqual(shown, [at('one', 'a.pdf'), at('documents', 'a.pdf'), at('documents')]);
}));

test('without any folder the system decides (#130)', async () => {
  const { pickers, shown } = world(() => null);
  await pickers.open(null, {});
  await pickers.save(null, { defaultPath: 'a.pdf' });
  assert.deepEqual(shown, [undefined, 'a.pdf']);
});
