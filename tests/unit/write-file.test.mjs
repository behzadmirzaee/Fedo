// Saving that fails half-way leaves the file as it was (#131).
import { afterEach, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import fs, { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';

const { writeDocument } = createRequire(import.meta.url)('../../electron/write-file.js');
let dir;
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'fedo-write-')); });
afterEach(() => { rmSync(dir, { recursive: true, force: true }); });
const full = () => Object.assign(new Error('ENOSPC: no space left on device, write'), { code: 'ENOSPC' });

test('the text is written, and the file stays the same file', async () => {
  const file = join(dir, 'a.md');
  writeFileSync(file, 'old');
  chmodSync(file, 0o640);
  const { ino } = statSync(file);
  symlinkSync(file, join(dir, 'link.md'));
  await writeDocument(join(dir, 'link.md'), 'سلام new');
  assert.equal(readFileSync(file, 'utf8'), 'سلام new');
  assert.deepEqual([statSync(file).ino, statSync(file).mode & 0o777], [ino, 0o640]);
  await writeDocument(join(dir, 'b.md'), 'x');
  assert.equal(readFileSync(join(dir, 'b.md'), 'utf8'), 'x');
});
test('when the disk fills up on the way, the old text comes back (#131)', async (t) => {
  const file = join(dir, 'a.md');
  writeFileSync(file, 'the whole old text');
  const { writeFile } = fs.promises;
  let first = true;
  t.mock.method(fs.promises, 'writeFile', async (path, data) => {
    if (!first) return writeFile(path, data);
    first = false;
    await writeFile(path, data.subarray(0, 5));
    throw full();
  });
  await assert.rejects(writeDocument(file, 'a much longer new text'), { code: 'ENOSPC' });
  assert.equal(readFileSync(file, 'utf8'), 'the whole old text');
  first = true;
  await assert.rejects(writeDocument(join(dir, 'new.md'), 'a much longer new text'), { code: 'ENOSPC' });
  assert.equal(existsSync(join(dir, 'new.md')), false);
});
test('without room the file is not touched at all (#131)', async (t) => {
  const file = join(dir, 'a.md');
  writeFileSync(file, 'old');
  t.mock.method(fs.promises, 'statfs', async () => ({ bavail: 1, bsize: 10 }));
  const written = t.mock.method(fs.promises, 'writeFile');
  await assert.rejects(writeDocument(file, 'x'.repeat(14)), (error) => error.code === 'ENOSPC' && error.message.startsWith('ENOSPC:'));
  assert.equal(written.mock.callCount(), 0);
  await writeDocument(file, 'x'.repeat(13));
  t.mock.method(fs.promises, 'statfs', async () => { throw new Error('not supported'); });
  await writeDocument(file, 'y'.repeat(50));
  assert.equal(readFileSync(file, 'utf8'), 'y'.repeat(50));
});
