// The unsaved text of a document that is saved in Telegram alone, once its tab or window closes (#194).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SETTLE, until, wait, withFedo } from '../helpers/app.mjs';
import { withTelegramDoc } from '../helpers/telegram.mjs';

const ROW = '.recent-row:has(.unsaved)';
const openTabs = async (fedo) => (await fedo.tabs()).length;
const versions = (page, id) => page.evaluate((key) => window.api.historyList(key).then((list) => Promise.all(list.map((item) => window.api.historyRead(key, item.id)))), `telegram:${id}`);

async function openDoc(fedo) {
  await fedo.page.locator('#btn-menu').click();
  await fedo.page.locator('.menu .mi', { hasText: 'Open from Telegram' }).click();
  await fedo.page.locator('.qo-list button, .qo-list [role="option"], .qo-list .qo-row').first().waitFor();
  await fedo.key('Enter');
  await until(async () => (await fedo.text()).startsWith('one'));
  await wait(200);
}
async function add(fedo, text) {
  await fedo.caretInFirst();
  await fedo.type(text);
  await wait(SETTLE);
}
async function closeTab(fedo) {
  const before = await openTabs(fedo);
  await fedo.key('Control+w');
  assert.ok(await until(async () => await openTabs(fedo) === before - 1), 'the tab closed');
  await wait(200);
}
/** what the row of the closed document says its button does */
async function dropLabel(fedo) {
  await fedo.page.locator('.side-tabs button[data-v="recent"]').click();
  return fedo.page.locator(`${ROW} .unsaved-drop`).getAttribute('title', { timeout: 5000 });
}

test('closing the tab keeps the unsaved text among the versions, and Recent speaks of changes (#194)', withTelegramDoc('one\n', async (fedo, { id, saved }) => {
  const { page } = fedo;
  await openDoc(fedo);
  await add(fedo, ' two');
  await closeTab(fedo);
  assert.ok(await until(async () => (await versions(page, id)).includes('one two\n')), 'the text is a version');
  assert.match((await fedo.toasts()).join('\n'), /unsaved changes are kept/);
  assert.equal(await dropLabel(fedo), 'Discard unsaved changes');

  await page.locator(ROW).click({ button: 'right' });
  assert.equal(await page.locator('.menu .mi', { hasText: 'Discard unsaved changes' }).count(), 1);
  await fedo.key('Escape');
  await page.locator(ROW).hover();
  await page.locator(`${ROW} .unsaved-drop`).click();
  assert.ok(await until(async () => (await fedo.toasts()).some((toast) => /Unsaved changes to .*Doc.* discarded/.test(toast))));
  assert.equal(saved(), 'one\n');
  await openDoc(fedo);
  assert.equal(await fedo.text(), 'one');
  assert.ok((await versions(page, id)).includes('one two\n'), 'still a version after it was discarded');
  assert.deepEqual(fedo.errors, []);
}));

test('text that came back after a crash is a version too once its tab closes (#194)', withTelegramDoc('one\n', async (fedo, { id }) => {
  const { page } = fedo;
  await openDoc(fedo);
  await add(fedo, ' two');
  await wait(1200);
  await page.reload();
  await page.waitForFunction(() => window.__nvReady, null, { timeout: 20000 });
  assert.equal(await until(() => fedo.text(), (text) => text === 'one two'), 'one two');
  await closeTab(fedo);
  assert.ok(await until(async () => (await versions(page, id)).includes('one two\n')));
}));

test('closing the window keeps the unsaved text among the versions (#194)', withTelegramDoc('one\n', async (fedo, { id }) => {
  const opens = fedo.app.waitForEvent('window');
  await fedo.key('Control+n');
  const other = await opens;
  await other.waitForFunction(() => window.__nvReady, null, { timeout: 20000 });
  await openDoc(fedo);
  await add(fedo, ' two');
  const gone = fedo.page.waitForEvent('close');
  await fedo.app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows().sort((a, b) => a.id - b.id)[0].close(); });
  await gone;
  assert.ok((await versions(other, id)).includes('one two\n'));
}));

test('a document closed without changes adds no version (#194)', withTelegramDoc('one\n', async (fedo, { id }) => {
  await openDoc(fedo);
  await closeTab(fedo);
  await wait(300);
  assert.deepEqual(await versions(fedo.page, id), []);
}));

test('a document that was never saved is still deleted from Fedo (#194)', withFedo({ files: { 'a.md': 'other\n' } }, async (fedo) => {
  await fedo.key('Control+t');
  await until(async () => await openTabs(fedo) === 2);
  await add(fedo, 'draft');
  await closeTab(fedo);
  assert.match((await fedo.toasts()).join('\n'), /stays under Recent/);
  assert.equal(await dropLabel(fedo), 'Delete from Fedo');
}));
