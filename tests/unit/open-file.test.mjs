// What a link in a document may open without asking (#129).
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';

const { openFile, isSafe, serverOf } = createRequire(import.meta.url)('../../electron/open-file.js');
let dir;
before(() => { dir = mkdtempSync(join(tmpdir(), 'fedo-open-')); });
after(() => { rmSync(dir, { recursive: true, force: true }); });
const fakeShell = (error = '') => ({ opened: [], openPath(p) { this.opened.push(p); return Promise.resolve(error); } });

test('documents, pictures, sound and video open without a question; the rest does not', () => {
  for (const name of ['a.pdf', 'گزارش نهایی.docx', 'A.PNG', 'x.y.mp4', 'C:\\docs\\a.pdf', 'C:/docs/a.html']) assert.equal(isSafe(name), true, name);
  for (const name of ['a.exe', 'a.bat', 'a.cmd', 'a.lnk', 'a.vbs', 'a.js', 'a.ps1', 'a.msi', 'a.scr', 'a.url', 'a.docm', 'a.pdf.exe', 'a.exe.', 'a.exe ', 'a', 'a.pdf:b.exe', 'a.exe:b.pdf']) assert.equal(isSafe(name), false, name);
});
test('network paths are known whichever way they are written', () => {
  for (const p of ['//server/share/a.pdf', '\\\\Server\\share\\a.pdf', '/\\server\\a.pdf']) assert.equal(serverOf(p), 'server', p);
  assert.equal(serverOf('\\\\?\\C:\\a.pdf'), '?');
  for (const p of ['/home/a.pdf', 'C:/a.pdf', 'C:\\a.pdf']) assert.equal(serverOf(p), '', p);
});
test('nothing is opened before the answer', async () => {
  const shell = fakeShell();
  for (const name of ['doc.pdf', 'tool.exe']) writeFileSync(join(dir, name), 'x');
  mkdirSync(join(dir, 'folder'));
  assert.equal(await openFile(shell, join(dir, 'doc.pdf')), 'opened');
  assert.equal(await openFile(shell, join(dir, 'folder')), 'opened');
  assert.equal(await openFile(shell, join(dir, 'tool.exe')), 'ask');
  assert.equal(await openFile(shell, '//server/share/a.pdf'), 'ask-network');
  assert.equal(await openFile(shell, '//server/share/a.pdf', { from: '//other/share/doc.md' }), 'ask-network');
  assert.equal(await openFile(shell, '//server/share/a.pdf', { from: '\\\\SERVER\\share\\doc.md' }), 'missing');
  assert.equal(await openFile(shell, join(dir, 'missing.exe')), 'missing');
  assert.equal(shell.opened.length, 2);
  assert.equal(await openFile(shell, join(dir, 'tool.exe'), { sure: true }), 'opened');
  assert.deepEqual(await openFile(fakeShell('no app'), join(dir, 'doc.pdf')), { error: 'no app' });
});
