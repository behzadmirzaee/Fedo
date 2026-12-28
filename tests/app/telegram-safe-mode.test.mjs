// Safe mode stays on for a document saved in Telegram alone (#192).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Fedo, SETTLE, until, wait } from '../helpers/app.mjs';
import { withTelegramDoc } from '../helpers/telegram.mjs';

const isLocked = (fedo) => fedo.page.evaluate(() => document.querySelector('.pane.active').classList.contains('locked'));
const lockIs = (fedo, on) => until(() => isLocked(fedo), (locked) => locked === on);
const front = async (fedo) => (await fedo.tabs()).find((tab) => tab.active)?.name;
const inFront = (fedo, name) => until(() => front(fedo), (shown) => shown === name);
const remembered = (fedo) => fedo.page.evaluate(async () => (await window.api.getSettings()).locked);

async function openDoc(fedo) {
  await fedo.page.locator('#btn-menu').click();
  await fedo.page.locator('.menu .mi', { hasText: 'Open from Telegram' }).click();
  await fedo.page.locator('.telegram-open .qo-item').first().waitFor();
  await fedo.key('Enter');
  assert.equal(await inFront(fedo, 'Doc'), 'Doc');
  await wait(SETTLE);
}
async function setSafeMode(fedo, on) {
  await fedo.key('F8');
  assert.equal(await lockIs(fedo, on), on);
  await wait(SETTLE);
}
async function closeTab(fedo, name) {
  await fedo.key('Control+w');
  await until(async () => !(await fedo.tabs()).some((tab) => tab.name === name));
  await wait(SETTLE);
}
async function bringBack(fedo, name) {
  await fedo.key('Control+Shift+t');
  assert.equal(await inFront(fedo, name), name);
}

test('safe mode is still on when the document opens again, and stays off once turned off (#192)', withTelegramDoc('one\n', async (fedo) => {
  await openDoc(fedo);
  assert.equal(await isLocked(fedo), false);
  await setSafeMode(fedo, true);
  await closeTab(fedo, 'Doc');
  await openDoc(fedo);
  assert.equal(await lockIs(fedo, true), true, 'from the Telegram list');
  await fedo.type('typed');
  await wait(SETTLE);
  assert.equal(await fedo.text(), 'one');
  await closeTab(fedo, 'Doc');
  await bringBack(fedo, 'Doc');
  assert.equal(await lockIs(fedo, true), true, 'with Ctrl+Shift+T');
  await setSafeMode(fedo, false);
  await closeTab(fedo, 'Doc');
  await openDoc(fedo);
  assert.equal(await isLocked(fedo), false);
  assert.deepEqual(fedo.errors, []);
}));

test('safe mode is still on after a restart (#192)', withTelegramDoc('one\n', async (fedo) => {
  await openDoc(fedo);
  await setSafeMode(fedo, true);
  await fedo.closeWindow();
  const again = await Fedo.start({ profile: fedo.profile, folder: fedo.dir });
  try {
    assert.equal(await inFront(again, 'Doc'), 'Doc');
    assert.equal(await lockIs(again, true), true);
    assert.equal(await again.text(), 'one');
    assert.deepEqual(again.errors, []);
  } finally { await again.quit({ keep: true }); }
}));

test('saved on the computer, safe mode goes along to the file (#192)', withTelegramDoc('one\n', async (fedo) => {
  await openDoc(fedo);
  await setSafeMode(fedo, true);
  await fedo.app.evaluate(({ dialog }, path) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath: path }); }, fedo.path('mine.md'));
  await fedo.key('Control+Shift+s');
  await fedo.page.locator('.save-modal .sv-link').first().click();
  assert.equal(await inFront(fedo, 'mine.md'), 'mine.md');
  const names = await until(() => remembered(fedo), (list) => list?.join().endsWith('mine.md'));
  assert.equal(names.length, 1, names.join());
  assert.match(names[0], /mine\.md$/);
  await closeTab(fedo, 'mine.md');
  await fedo.open('mine.md');
  assert.equal(await lockIs(fedo, true), true);
  assert.deepEqual(fedo.errors, []);
}));

test('a new document in safe mode keeps it once it is saved in Telegram (#192)', withTelegramDoc('one\n', async (fedo) => {
  await fedo.page.evaluate(() => window.api.changeSettings({ set: { lastSavePlace: 'telegram' } }));
  await fedo.closeWindow();
  const again = await Fedo.start({ profile: fedo.profile, folder: fedo.dir, open: ['a.md'] });
  try {
    await again.key('Control+t');
    await again.page.locator('.pane.active .ProseMirror').click();
    await again.type('fresh');
    await wait(SETTLE);
    await setSafeMode(again, true);
    assert.deepEqual(await remembered(again), []);
    await again.key('Control+s');
    await again.page.locator('.save-modal button', { hasText: 'Save to Telegram' }).click();
    const names = await until(() => remembered(again), (list) => list.length === 1);
    assert.match(names.join(), /^telegram:[^,]+$/);
    assert.equal(await isLocked(again), true);
    assert.deepEqual(again.errors, []);
  } finally { await again.quit({ keep: true }); }
}));
