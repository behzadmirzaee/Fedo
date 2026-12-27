// Safe mode belongs to the document, also once its file has another name (#209).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Fedo, SETTLE, until, wait, withFedo } from '../helpers/app.mjs';

const FILES = { 'a.md': 'a\n', 'b.md': 'one\n' };
const isLocked = (fedo) => fedo.page.evaluate(() => document.querySelector('.pane.active').classList.contains('locked'));
const inFront = (fedo, name) => until(async () => (await fedo.tabs()).find((tab) => tab.active)?.name, (shown) => shown === name);

async function openLocked(fedo, name) {
  await fedo.open(name);
  await fedo.key('F8');
  assert.equal(await until(() => isLocked(fedo)), true);
  await wait(SETTLE);
}
async function rename(fedo, name) {
  await fedo.key('F2');
  await fedo.page.locator('.tab input').first().waitFor();
  await fedo.key('Control+a');
  await fedo.type(name);
  await fedo.key('Enter');
  assert.equal(await inFront(fedo, `${name}.md`), `${name}.md`);
  await wait(SETTLE);
}
async function saveAs(fedo, name) {
  await fedo.app.evaluate(({ dialog }, path) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath: path }); }, fedo.path(name));
  await fedo.key('Control+Shift+s');
  await fedo.page.locator('.save-modal .sv-link').first().click();
  assert.equal(await inFront(fedo, name), name);
  await wait(SETTLE);
}
async function lockedWhenOpenedAgain(fedo, name) {
  await fedo.reopen(name);
  await wait(SETTLE);
  return isLocked(fedo);
}

test('a renamed file is still in safe mode when it opens again, and a new file at the old name is not (#209)', withFedo({ files: FILES }, async (fedo) => {
  await openLocked(fedo, 'b.md');
  await rename(fedo, 'c');
  assert.equal(await lockedWhenOpenedAgain(fedo, 'c.md'), true);
  fedo.write('b.md', 'another\n');
  await fedo.open('b.md');
  await wait(SETTLE);
  assert.equal(await isLocked(fedo), false);
  assert.deepEqual(fedo.errors, []);
}));

test('a renamed file is still in safe mode after a restart (#209)', withFedo({ files: FILES }, async (fedo) => {
  await openLocked(fedo, 'b.md');
  await rename(fedo, 'c');
  await fedo.closeWindow();
  const again = await Fedo.start({ profile: fedo.profile, folder: fedo.dir });
  try {
    await again.open('c.md');
    assert.equal(await until(() => isLocked(again)), true);
    assert.deepEqual(again.errors, []);
  } finally { await again.quit({ keep: true }); }
}));

test('saved under another name, both files are in safe mode when they open again (#209)', withFedo({ files: FILES }, async (fedo) => {
  await openLocked(fedo, 'b.md');
  await saveAs(fedo, 'd.md');
  assert.equal(await lockedWhenOpenedAgain(fedo, 'd.md'), true);
  await fedo.open('b.md');
  await wait(SETTLE);
  assert.equal(await isLocked(fedo), true);
  assert.deepEqual(fedo.errors, []);
}));

test('an unlocked file saved over a name that was in safe mode stays unlocked (#209)', withFedo({ files: FILES }, async (fedo) => {
  await openLocked(fedo, 'b.md');
  await fedo.key('Control+w');
  await fedo.open('a.md');
  await saveAs(fedo, 'b.md');
  await fedo.key('Control+t');
  assert.equal(await lockedWhenOpenedAgain(fedo, 'b.md'), false);
  assert.deepEqual(fedo.errors, []);
}));
