// The same document, saved in Telegram alone, open in two tabs or two windows (#190).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { SETTLE, until, wait } from '../helpers/app.mjs';
import { withTelegramDoc } from '../helpers/telegram.mjs';

const NAME = 'Doc';
const textIn = (page) => page.evaluate(() => [...document.querySelector('.pane.active .ProseMirror').children].map((block) => block.innerText.trim()).join('\n').trimEnd());
const dialogIn = (page) => page.evaluate(() => document.querySelector('.dialog')?.innerText.replace(/\n+/g, ' / ') ?? null);
const tabsIn = (page) => page.evaluate(() => [...document.querySelectorAll('.tab')].map((tab) => tab.querySelector('.t-title')?.textContent.trim()));
const isDirty = (page) => page.evaluate(() => document.querySelector('.tab.active').classList.contains('dirty'));
const docTabs = async (page) => (await tabsIn(page)).filter((name) => name === NAME).length;
const versions = (page, id) => page.evaluate((key) => window.api.historyList(key).then((list) => Promise.all(list.map((item) => window.api.historyRead(key, item.id)))), `telegram:${id}`);

async function openDoc(page) {
  await page.locator('#btn-menu').click();
  await page.locator('.menu .mi', { hasText: 'Open from Telegram' }).click();
  await page.locator('.qo-list button, .qo-list [role="option"], .qo-list .qo-row').first().waitFor();
  await page.keyboard.press('Enter');
  await until(async () => await docTabs(page) === 1 && (await textIn(page)).startsWith('one'));
  await wait(200);
}
async function add(page, text) {
  await page.locator('.pane.active .ProseMirror > p').first().click();
  await page.keyboard.press('End');
  await page.keyboard.type(text);
  await wait(SETTLE);
}
async function save(page) {
  await page.keyboard.press('Control+s');
  await until(async () => !await isDirty(page));
  await wait(200);
}
async function closeTab(page) {
  const before = await docTabs(page);
  await page.keyboard.press('Control+w');
  await until(async () => await docTabs(page) === before - 1);
  await wait(200);
}
async function bringBack(page) {
  await page.keyboard.press('Control+Shift+t');
  await wait(900);
}
async function secondWindow(fedo) {
  const opens = fedo.app.waitForEvent('window');
  await fedo.key('Control+n');
  const page = await opens;
  await page.waitForFunction(() => window.__nvReady, null, { timeout: 20000 });
  await wait(500);
  return page;
}
const press = (page, label) => page.locator('.dialog button', { hasText: label }).click();

test('Ctrl+Shift+T goes to the tab that shows the document already (#190)', withTelegramDoc('one\n', async (fedo, { saved }) => {
  const { page } = fedo;
  await openDoc(page);
  await closeTab(page);
  await openDoc(page);
  await add(page, ' two');
  await save(page);
  await bringBack(page);
  assert.equal(await docTabs(page), 1);
  assert.equal(await textIn(page), 'one two');
  await add(page, ' three');
  await save(page);
  assert.equal(saved(), 'one two three\n');
  assert.deepEqual(fedo.errors, []);
}));

test('Ctrl+Shift+T brings the text that was saved last, not the one the tab was closed with (#190)', withTelegramDoc('one\n', async (fedo, { saved }) => {
  const { page } = fedo;
  await openDoc(page);
  await closeTab(page);
  const other = await secondWindow(fedo);
  await openDoc(other);
  await add(other, ' two');
  await save(other);
  await page.evaluate(() => window.api.reopenClosed());
  assert.ok(await until(async () => await docTabs(page) === 1));
  assert.equal(await until(() => textIn(page), (text) => text === 'one two'), 'one two');
  await add(page, ' three');
  await save(page);
  assert.equal(await dialogIn(page), null);
  assert.equal(saved(), 'one two three\n');
}));

test('Ctrl+Shift+T still brings back text that was not saved, and asks when the document was saved since (#190)', withTelegramDoc('one\n', async (fedo, { saved }) => {
  const { page } = fedo;
  await openDoc(page);
  await add(page, ' mine');
  await closeTab(page);
  await bringBack(page);
  assert.equal(await textIn(page), 'one mine');
  assert.equal(await dialogIn(page), null);
  assert.equal(await isDirty(page), true);
  assert.equal(saved(), 'one\n');

  const other = await secondWindow(fedo);
  await openDoc(other);
  await closeTab(page);
  await add(other, ' theirs');
  await save(other);
  await page.evaluate(() => window.api.reopenClosed());
  assert.ok(await until(() => dialogIn(page)), 'asked');
  await press(page, 'Keep my version');
  await wait(300);
  assert.equal(await textIn(page), 'one mine');
  assert.equal(saved(), 'one theirs\n');
  await save(page);
  assert.equal(saved(), 'one mine\n');
}));

test('a save in one window shows in the other (#190)', withTelegramDoc('one\n', async (fedo, { saved, telegram }) => {
  const { page } = fedo;
  const other = await secondWindow(fedo);
  await openDoc(page);
  await openDoc(other);
  await add(page, ' two');
  await save(page);
  assert.equal(await until(() => textIn(other), (text) => text === 'one two'), 'one two');
  assert.equal(await isDirty(other), false);
  await add(other, ' three');
  await save(other);
  assert.equal(await until(() => textIn(page), (text) => text === 'one two three'), 'one two three');
  assert.deepEqual([await dialogIn(page), await dialogIn(other)], [null, null]);
  assert.equal(saved(), 'one two three\n');
  assert.ok(await until(() => telegram.last.includes('one two three')), 'sent to Telegram');
}));

for (const [answer, shown, kept, among] of [['Keep my version', 'one mine', 'one mine\n', 'one theirs\n'], ['Load new version', 'one theirs', 'one theirs\n', 'one mine\n']]) {
  test(`with changes in both windows it asks; «${answer}» (#190)`, withTelegramDoc('one\n', async (fedo, { id, saved }) => {
    const { page } = fedo;
    const other = await secondWindow(fedo);
    await openDoc(page);
    await openDoc(other);
    await add(other, ' mine');
    await add(page, ' theirs');
    await save(page);
    assert.match(await until(() => dialogIn(other)) ?? '', /another window/);
    assert.equal(saved(), 'one theirs\n');
    await press(other, answer);
    await wait(300);
    if (await isDirty(other)) await save(other);
    assert.equal(await textIn(other), shown);
    assert.equal(saved(), kept);
    assert.equal(await until(() => textIn(page), (text) => text === shown), shown);
    assert.ok((await versions(other, id)).includes(among), 'the other text is among the versions');
    assert.deepEqual([await dialogIn(page), await dialogIn(other)], [null, null]);
  }));
}

test('a text this window was not told of is not written over either (#190)', withTelegramDoc('one\n', async (fedo, { id, saved }) => {
  const { page } = fedo;
  await openDoc(page);
  await add(page, ' mine');
  writeFileSync(fedo.path(`profile/telegram-docs/${id}.md`), 'theirs\n');
  await page.keyboard.press('Control+s');
  assert.ok(await until(() => dialogIn(page)), 'asked');
  assert.equal(saved(), 'theirs\n');
  await press(page, 'Load new version');
  assert.equal(await until(() => textIn(page), (text) => text === 'theirs'), 'theirs');
  assert.equal(saved(), 'theirs\n');
}));

test('saving many times in one window asks nothing (#190)', withTelegramDoc('one\n', async (fedo, { saved }) => {
  const { page } = fedo;
  await openDoc(page);
  await add(page, ' a');
  for (const word of [' b', ' c', ' d']) {
    await page.keyboard.press('Control+s');
    await page.keyboard.press('Control+s');
    await page.keyboard.type(word);
    await page.keyboard.press('Control+s');
    await wait(100);
  }
  await wait(SETTLE);
  await save(page);
  assert.equal(await dialogIn(page), null);
  assert.equal(await textIn(page), 'one a b c d');
  assert.equal(saved(), 'one a b c d\n');
  assert.deepEqual((await fedo.toasts()).filter((toast) => /updated/i.test(toast)), []);
}));

test('a window that closes leaves no second tab of the document (#190)', withTelegramDoc('one\n', async (fedo, { saved }) => {
  const { page } = fedo;
  const other = await secondWindow(fedo);
  await openDoc(page);
  await openDoc(other);
  await add(other, ' two');
  const gone = other.waitForEvent('close');
  await fedo.app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows().sort((a, b) => b.id - a.id)[0].close(); });
  await gone;
  assert.equal(await until(() => textIn(page), (text) => text === 'one two'), 'one two');
  assert.equal(await docTabs(page), 1);
  assert.equal(await isDirty(page), true);
  await save(page);
  assert.equal(await dialogIn(page), null);
  assert.equal(saved(), 'one two\n');
}));

test('a tab moved to a window of its own saves on there without a question (#190)', withTelegramDoc('one\n', async (fedo, { saved }) => {
  const { page } = fedo;
  await openDoc(page);
  await add(page, ' two');
  await save(page);
  await add(page, ' three');
  const opens = fedo.app.waitForEvent('window');
  await page.locator('.tab.active').click({ button: 'right' });
  await page.locator('.menu .mi', { hasText: 'Move to new window' }).click();
  const other = await opens;
  await other.waitForFunction(() => window.__nvReady, null, { timeout: 20000 });
  assert.equal(await until(() => textIn(other), (text) => text === 'one two three'), 'one two three');
  assert.equal(await until(() => docTabs(page), (count) => count === 0), 0);
  await wait(500);
  await save(other);
  assert.equal(await dialogIn(other), null);
  assert.equal(saved(), 'one two three\n');
}));

test('once it was saved as a file, another window goes on beside it (#190)', withTelegramDoc('one\n', async (fedo, { id }) => {
  const { page } = fedo;
  const other = await secondWindow(fedo);
  await openDoc(page);
  await openDoc(other);
  await add(other, ' mine');
  fedo.write('doc.md', 'one\n');
  await page.evaluate(([doc, path]) => window.api.tgAdopt(doc, path), [id, fedo.path('doc.md')]);
  await save(other);
  const { files } = await other.evaluate(() => window.api.tgState());
  assert.deepEqual(files.map((file) => [file.id === id, file.kept, file.path === fedo.path('doc.md')]).sort(), [[false, true, false], [true, false, true]]);
  assert.equal(fedo.read('doc.md'), 'one\n');
}));

test('unsaved text and the version it belongs to survive a restart (#190)', withTelegramDoc('one\n', async (fedo, { id, saved }) => {
  const { page } = fedo;
  await openDoc(page);
  await add(page, ' two');
  await save(page);
  await add(page, ' mine');
  await wait(1200);
  await page.reload();
  await page.waitForFunction(() => window.__nvReady, null, { timeout: 20000 });
  assert.equal(await until(() => textIn(page), (text) => text === 'one two mine'), 'one two mine');
  assert.equal(await dialogIn(page), null);
  await wait(1200);
  writeFileSync(fedo.path(`profile/telegram-docs/${id}.md`), 'theirs\n');
  await page.keyboard.press('Control+s');
  assert.ok(await until(() => dialogIn(page)), 'asked');
  assert.equal(saved(), 'theirs\n');
}));
