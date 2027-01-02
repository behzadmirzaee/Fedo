// The Telegram icon on a tab sends the document with one click (#254).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { readFileSync } from 'node:fs';
import { until, wait } from '../helpers/app.mjs';
import { connect, disconnect, telegramState, withTelegramDoc } from '../helpers/telegram.mjs';

const TEXT = 'first text of the document\n';
const icon = (page) => page.locator('.tab.active .t-tg');
const looks = (page, kind) => until(async () => (await icon(page).getAttribute('class'))?.includes(kind));
const toastText = (page) => page.locator('.toast').innerText();
const arrived = (telegram, count) => until(() => telegram.uploads.length === count);
const syncedFile = async (page, name) => (await telegramState(page)).files.find((file) => file.name === name);
async function typeAtEnd(fedo, text) {
  await fedo.page.locator('.pane.active .ProseMirror p').first().click();
  await fedo.key('End');
  await fedo.page.keyboard.type(text);
}

test('a click sends a file with its latest text, and a second click updates the same message', withTelegramDoc(TEXT, async (fedo, { telegram }) => {
  const { page } = fedo;
  await typeAtEnd(fedo, ' and more');
  const release = telegram.hold();
  await icon(page).click();
  assert.ok(await looks(page, 'sending'), 'the icon shows that it is on its way');
  assert.equal(await page.locator('.telegram-card').count(), 0, 'no card');
  assert.ok(await arrived(telegram, 1));
  release();
  assert.ok(await looks(page, 'sent'));
  assert.match(telegram.last, /other and more/);
  assert.match(readFileSync(join(fedo.dir, 'a.md'), 'utf8'), /other and more/, 'it is saved first');
  assert.equal(telegram.uploads[0].method, 'sendDocument');
  assert.equal(await page.evaluate(() => document.activeElement?.closest('.ProseMirror') !== null), true, 'the caret stays in the text');

  await icon(page).click();
  assert.ok(await arrived(telegram, 2), 'also when nothing changed');
  assert.equal(telegram.uploads[1].method, 'editMessageMedia');
  assert.ok(await looks(page, 'sent'));
  assert.equal((await syncedFile(page, 'a.md')).on, true);

  await page.locator('.tab.active .t-title').click({ button: 'right' });
  await page.locator('.menu').getByText('Sync with Telegram').click();
  assert.equal(await until(async () => (await syncedFile(page, 'a.md')).on === false), true, 'the right-click menu still turns it off');
  assert.deepEqual(fedo.errors, []);
}));

test('a document without a file goes too, an empty one does not', withTelegramDoc(TEXT, async (fedo, { telegram }) => {
  const { page } = fedo;
  await fedo.key('Control+t');
  await wait(300);
  await icon(page).click();
  assert.match(await toastText(page), /still empty/);
  await wait(1200);
  assert.equal(telegram.uploads.length, 0);
  await typeAtEnd(fedo, 'a new thought');
  await icon(page).click();
  assert.ok(await arrived(telegram, 1));
  assert.match(telegram.last, /a new thought/);
  assert.ok(await looks(page, 'sent'));
  await typeAtEnd(fedo, ' and its end');
  await icon(page).click();
  assert.ok(await arrived(telegram, 2));
  assert.match(telegram.last, /a new thought and its end/);
  assert.equal(telegram.uploads[1].method, 'editMessageMedia');
  assert.deepEqual(fedo.errors, []);
}));

test('pictures that could not go along are named after sending', withTelegramDoc(TEXT, async (fedo, { telegram }) => {
  const { page } = fedo;
  await fedo.key('Control+/');
  await page.locator('.pane.active .cm-content').click();
  await fedo.key('Control+End');
  await page.keyboard.type('![](gone.png)');
  await icon(page).click();
  assert.ok(await arrived(telegram, 1));
  assert.ok(await until(async () => /Images not sent: 1[\s\S]*gone\.png/.test(await toastText(page).catch(() => ''))));
  assert.deepEqual(fedo.errors, []);
}));

test('without a connection the icon opens the Telegram settings, and with the extension off there is none', withTelegramDoc(TEXT, async (fedo, { telegram }) => {
  const { page } = fedo;
  await disconnect(page);
  assert.match(await icon(page).getAttribute('title'), /not connected/);
  await icon(page).click();
  await page.locator('.telegram-sheet').waitFor();
  assert.equal(telegram.uploads.length, 0);
  await fedo.key('Escape');
  await fedo.key('Escape');
  await connect(page, telegram, 7);
  await until(async () => (await page.locator('.overlay').count()) === 0);
  await icon(page).click();
  assert.ok(await until(() => telegram.uploads.some(() => /other/.test(telegram.last))));
  await page.evaluate(() => window.api.tgEnable(false));
  assert.ok(await until(async () => (await page.locator('.t-tg').count()) === 0));
  assert.deepEqual(fedo.errors, []);
}));
