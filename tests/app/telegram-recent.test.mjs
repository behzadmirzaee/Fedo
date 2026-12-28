// Documents saved in Telegram alone, in «Recent» and in Quick open (#189).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rmSync } from 'node:fs';
import { SETTLE, secondWindow, until, wait } from '../helpers/app.mjs';
import { withTelegramDoc } from '../helpers/telegram.mjs';

const ROW = '.recent-row[data-address="telegram:doc-1"]';
const showRecent = (page) => page.locator('.side-tabs button[data-v="recent"]').click();
const rows = (page) => page.evaluate(() => [...document.querySelectorAll('.recent-row')].map((row) => row.querySelector('.recent-main').innerText.replace(/\s*\n+\s*/g, ' / ')));
const openTabs = async (fedo) => (await fedo.tabs()).map((tab) => tab.name);
const toastSays = (fedo, text) => until(async () => (await fedo.toasts()).some((toast) => text.test(toast)));

async function openFromMenu(fedo) {
  await fedo.page.locator('#btn-menu').click();
  await fedo.page.locator('.menu .mi', { hasText: 'Open from Telegram' }).click();
  await fedo.page.locator('.telegram-open .qo-item').first().waitFor();
  await fedo.key('Enter');
  assert.equal(await until(() => fedo.text(), (text) => text === 'one'), 'one');
  await wait(200);
}
async function closeTab(fedo) {
  const before = (await openTabs(fedo)).length;
  await fedo.key('Control+w');
  assert.ok(await until(async () => (await openTabs(fedo)).length === before - 1), 'the tab closed');
  await wait(200);
}
async function openedAndClosed(fedo) {
  await openFromMenu(fedo);
  await closeTab(fedo);
  await showRecent(fedo.page);
  await fedo.page.locator(ROW).waitFor({ timeout: 5000 });
}

test('it is in Recent after its tab closed, and a click opens it (#189)', withTelegramDoc('one\n', async (fedo) => {
  const { page } = fedo;
  await openedAndClosed(fedo);
  const [first, second, ...others] = await rows(page);
  assert.match(first, /^Doc \/ Only in Telegram · /);
  assert.match(second, /^a \/ /);
  assert.deepEqual(others, []);
  await page.locator(`${ROW} .recent-main`).dblclick();
  assert.equal(await until(() => fedo.text(), (text) => text === 'one'), 'one');
  await wait(500);
  assert.deepEqual(await openTabs(fedo), ['a.md', 'Doc'], 'one tab, also after two clicks');
  assert.ok(await until(() => page.locator(`${ROW}.current`).count()));
  await fedo.open('a.md');
  await page.locator(`${ROW} .recent-main`).click();
  assert.ok(await until(async () => (await fedo.tabs()).some((tab) => tab.name === 'Doc' && tab.active)));
  assert.equal((await openTabs(fedo)).length, 2);
  assert.deepEqual(fedo.errors, []);
}));

test('Quick open finds it (#189)', withTelegramDoc('one\n', async (fedo) => {
  const { page } = fedo;
  await openedAndClosed(fedo);
  await fedo.key('Control+p');
  const row = page.locator('.qo-item', { hasText: 'Doc' });
  await row.waitFor();
  assert.equal(await row.count(), 1);
  assert.match(await row.innerText(), /Only in Telegram/);
  await fedo.type('doc');
  await row.click(); // not Enter: letters of the test folder's random name can match too, and open tabs come first
  assert.equal(await until(() => fedo.text(), (text) => text === 'one'), 'one');
  await fedo.key('Control+p');
  await row.first().waitFor();
  assert.equal(await row.count(), 1, 'an open document is listed as its tab only');
}));

test('with unsaved text it stays one row, and discarding that leaves the document (#189)', withTelegramDoc('one\n', async (fedo, { saved }) => {
  const { page } = fedo;
  await openFromMenu(fedo);
  await fedo.caretInFirst();
  await fedo.type(' two');
  await wait(SETTLE);
  await closeTab(fedo);
  await showRecent(page);
  await page.locator(`${ROW} .unsaved`).waitFor();
  assert.equal((await rows(page)).length, 2);
  await page.locator(ROW).hover();
  await page.locator(`${ROW} .unsaved-drop`).click();
  assert.ok(await until(async () => await page.locator(`${ROW} .unsaved`).count() === 0));
  assert.match((await rows(page))[0], /^Doc \/ Only in Telegram/);
  assert.equal(saved(), 'one\n');
}));

test('taking it off the list leaves the document alone, and can be undone (#189)', withTelegramDoc('one\n', async (fedo, { telegram, saved }) => {
  const { page } = fedo;
  await openedAndClosed(fedo);
  await page.locator(ROW).hover();
  await page.locator(`${ROW} .recent-remove`).click();
  assert.ok(await until(async () => await page.locator(ROW).count() === 0));
  assert.ok(await toastSays(fedo, /“Doc.*” removed from the list/));
  assert.equal(saved(), 'one\n');
  assert.deepEqual(telegram.uploads, []);
  await page.locator('.toast button', { hasText: 'Undo' }).click();
  await page.locator(ROW).waitFor({ timeout: 5000 });
  await openFromMenu(fedo);
}));

test('saved as a file it is listed once, as that file (#189)', withTelegramDoc('one\n', async (fedo) => {
  const { page } = fedo;
  await openFromMenu(fedo);
  await showRecent(page);
  await page.locator(ROW).waitFor();
  await fedo.key('Control+Shift+s');
  await page.locator('#sv-name').fill('Mine');
  await fedo.key('Enter');
  assert.ok(await until(async () => await page.locator(ROW).count() === 0), 'the row of the document in Telegram is gone');
  assert.equal(fedo.read('Mine.md'), 'one\n');
  assert.deepEqual((await rows(page)).map((row) => row.split(' / ')[0]), ['Mine', 'a']);
}));

test('it opens without a connection, and says why when it cannot (#189)', withTelegramDoc('one\n', async (fedo, { id, telegram }) => {
  const { page } = fedo;
  await openedAndClosed(fedo);
  telegram.stop();
  await page.locator(`${ROW} .recent-main`).click();
  assert.equal(await until(() => fedo.text(), (text) => text === 'one'), 'one');
  await closeTab(fedo);
  rmSync(fedo.path(`profile/telegram-docs/${id}.md`));
  await page.locator(`${ROW} .recent-main`).click();
  assert.ok(await toastSays(fedo, /Could not open "Doc".*Telegram can't be reached.*Try again/), (await fedo.toasts()).join());
  await page.evaluate(() => window.api.tgDisconnect());
  await until(async () => (await page.evaluate(() => window.api.tgState())).bot === null);
  await page.locator(`${ROW} .recent-main`).click();
  assert.ok(await toastSays(fedo, /Telegram isn't connected/), (await fedo.toasts()).join());
  assert.equal(await page.locator(ROW).count(), 1, 'the row stays');
}));

test('a deleted message is told of, and the row stays (#189)', withTelegramDoc('one\n', async (fedo, { id }) => {
  const { page } = fedo;
  await openedAndClosed(fedo);
  rmSync(fedo.path(`profile/telegram-docs/${id}.md`));
  await page.locator(`${ROW} .recent-main`).click();
  assert.ok(await toastSays(fedo, /message may have been deleted in Telegram/), (await fedo.toasts()).join());
  assert.equal(await page.locator(ROW).count(), 1);
}));

const scrollOf = (page) => page.evaluate(() => Math.round(document.querySelector('.pane.active').scrollTop));
test('closed with its window it is in the Recent of the other one, and opens where it was read (#189, #195)', withTelegramDoc(Array.from({ length: 120 }, (_, i) => `one ${i}`).join('\n\n') + '\n', async (fedo) => {
  const { page } = fedo;
  await showRecent(page);
  const other = await secondWindow(fedo);
  await other.locator('#btn-menu').click();
  await other.locator('.menu .mi', { hasText: 'Open from Telegram' }).click();
  await other.locator('.telegram-open .qo-item').first().waitFor();
  await other.keyboard.press('Enter');
  await other.locator('.pane.active .ProseMirror > p', { hasText: 'one 119' }).waitFor();
  // the caret goes into the text a moment after it shows, and one frame later the page is put back where it was
  await other.waitForFunction(() => document.activeElement?.matches('.pane.active .ProseMirror'));
  await other.evaluate(() => new Promise((done) => { requestAnimationFrame(() => requestAnimationFrame(done)); }));
  await other.evaluate(() => { document.querySelector('.pane.active').scrollTop = 1500; });
  await wait(1200);
  assert.equal(await scrollOf(other), 1500, 'read up to here');
  const gone = other.waitForEvent('close');
  await fedo.app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows().sort((a, b) => b.id - a.id)[0].close(); });
  await gone;
  await page.locator(`${ROW} .recent-main`).click();
  await page.locator('.pane.active .ProseMirror > p', { hasText: 'one 119' }).waitFor();
  assert.equal(await until(() => scrollOf(page), (top) => top === 1500), 1500);
}));
