// A document that is saved in Telegram alone behaves as a file does when its window closes, when it opens again and in its links (#195).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Fedo, secondWindow, until, wait } from '../helpers/app.mjs';
import { withTelegramDoc } from '../helpers/telegram.mjs';

const NAME = 'Doc';
const LONG = Array.from({ length: 120 }, (_, i) => `one ${i}`).join('\n\n') + '\n';
const tabsIn = (page) => page.evaluate(() => [...document.querySelectorAll('.tab')].map((tab) => tab.querySelector('.t-title')?.textContent.trim()));
const hasDoc = async (page) => (await tabsIn(page)).includes(NAME);
const textIn = (page) => page.evaluate(() => document.querySelector('.pane.active .ProseMirror').innerText.trim());
const scrollIn = (page) => page.evaluate(() => Math.round(document.querySelector('.pane.active').scrollTop));

async function openDoc(page) {
  await page.locator('#btn-menu').click();
  await page.locator('.menu .mi', { hasText: 'Open from Telegram' }).click();
  await page.locator('.qo-list [role="option"]').first().waitFor();
  await page.keyboard.press('Enter');
  assert.ok(await until(() => hasDoc(page)));
  await until(async () => (await textIn(page)).startsWith('one'));
  await wait(200);
}
async function typeAtEnd(page, text) {
  await page.locator('.pane.active .ProseMirror > p').first().click();
  await page.keyboard.press('End');
  await page.keyboard.type(text);
}
/** the draft of a document is written a moment after it opened */
const draftWritten = () => wait(1200);
function change(fedo, patch) {
  const file = join(fedo.profile, 'settings.json');
  writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(file, 'utf8')), ...patch }));
}
/** closes the only window, and runs the rest in Fedo as it starts next time */
async function nextTime(fedo, run, patch = {}) {
  await fedo.closeWindow();
  change(fedo, patch);
  const next = await Fedo.start({ profile: fedo.profile, folder: fedo.dir });
  try { await run(next); } finally { await next.quit({ keep: true }); }
}
async function closeSecond(fedo, other) {
  const gone = other.waitForEvent('close');
  await fedo.app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows().sort((a, b) => b.id - a.id)[0].close(); });
  await gone;
  await wait(600);
}

test('with autosave on, closing the window right after typing saves the document and sends it (#195)', withTelegramDoc('one\n', async (fedo, { saved, telegram }) => {
  await fedo.page.evaluate(() => window.api.changeSettings({ set: { autosave: true } }));
  await fedo.page.reload();
  await fedo.page.waitForFunction(() => window.__nvReady, null, { timeout: 20000 });
  await openDoc(fedo.page);
  await typeAtEnd(fedo.page, ' two');
  await fedo.closeWindow();
  assert.equal(saved(), 'one two\n');
  assert.match(telegram.last, /one two/);
}));

test('without autosave the text waits in Fedo and comes back unsaved (#195)', withTelegramDoc('one\n', async (fedo, { saved }) => {
  await openDoc(fedo.page);
  await typeAtEnd(fedo.page, ' two');
  await nextTime(fedo, async (next) => {
    assert.equal(saved(), 'one\n');
    assert.ok(await hasDoc(next.page));
    assert.equal(await next.text(), 'one two');
  }, { restoreSession: false });
}));

test('a saved document closes with the second window, and Ctrl+Shift+T brings both back (#195)', withTelegramDoc('one\n', async (fedo) => {
  const other = await secondWindow(fedo);
  await openDoc(other);
  await draftWritten();
  await closeSecond(fedo, other);
  assert.deepEqual(await tabsIn(fedo.page), ['a.md']);
  const opens = fedo.app.waitForEvent('window');
  await fedo.page.evaluate(() => window.api.reopenClosed());
  const back = await opens;
  await back.waitForFunction(() => window.__nvReady, null, { timeout: 20000 });
  assert.ok(await until(() => hasDoc(back)));
  assert.equal(await textIn(back), 'one');
  await closeSecond(fedo, back);
  await nextTime(fedo, async (next) => { assert.deepEqual(await tabsIn(next.page), ['a.md']); });
}));

test('a document with unsaved text still moves to the window that stays (#195)', withTelegramDoc('one\n', async (fedo) => {
  const other = await secondWindow(fedo);
  await openDoc(other);
  await typeAtEnd(other, ' two');
  await closeSecond(fedo, other);
  assert.ok(await until(() => hasDoc(fedo.page)));
  assert.equal(await until(() => textIn(fedo.page), (text) => text === 'one two'), 'one two');
}));

test('a saved document comes back with the open tabs (#195)', withTelegramDoc('one\n', async (fedo) => {
  await openDoc(fedo.page);
  await draftWritten();
  await nextTime(fedo, async (next) => { assert.deepEqual(await tabsIn(next.page), ['a.md', NAME]); });
}));

test('with restoring tabs off, a saved document stays closed as files do (#195)', withTelegramDoc('one\n', async (fedo) => {
  await openDoc(fedo.page);
  await draftWritten();
  await nextTime(fedo, async (next) => {
    assert.ok(!(await tabsIn(next.page)).some((name) => name === NAME || name === 'a.md'));
    await openDoc(next.page);
    assert.equal(await next.text(), 'one');
  }, { restoreSession: false });
}));

test('the document opens again where it was read last (#195)', withTelegramDoc(LONG, async (fedo) => {
  const { page } = fedo;
  await openDoc(page);
  await page.evaluate(() => { document.querySelector('.pane.active').scrollTop = 1500; });
  await wait(200);
  await fedo.key('Control+w');
  await until(async () => !await hasDoc(page));
  await openDoc(page);
  assert.equal(await until(() => scrollIn(page), (top) => top === 1500), 1500);
}));

test('a link to a file beside the document says why it cannot open (#195)', withTelegramDoc('one [other](folder/other.md) [site](https://example.com)\n', async (fedo) => {
  await openDoc(fedo.page);
  await fedo.page.locator('.pane.active .ProseMirror a', { hasText: 'other' }).click({ modifiers: ['ControlOrMeta'] });
  assert.ok(await until(async () => (await fedo.toasts()).some((toast) => /“other\.md” did not open.*not saved on this computer/.test(toast))), (await fedo.toasts()).join('\n'));
  assert.deepEqual(fedo.errors, []);
}));
