// Documents saved in Telegram alone, once the bot is disconnected (#191).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SETTLE, until, wait } from '../helpers/app.mjs';
import { tokenOf, withTelegramDoc } from '../helpers/telegram.mjs';

const state = (page) => page.evaluate(() => window.api.tgState());
const disconnect = async (page) => { await page.evaluate(() => window.api.tgDisconnect()); await until(async () => (await state(page)).bot === null); };
const menuRow = (page) => page.locator('.menu .mi', { hasText: 'Open from Telegram' });

async function openList(page) {
  await page.locator('#btn-menu').click();
  await menuRow(page).click();
  await page.locator('.telegram-open .qo-item').first().waitFor();
}
const listed = (page) => page.evaluate(() => [...document.querySelectorAll('.telegram-open .qo-item')].map((row) => row.innerText.replace(/\s*\n+\s*/g, ' / ')));
async function openDoc(fedo, text) {
  await openList(fedo.page);
  await fedo.page.keyboard.press('Enter');
  assert.equal(await until(() => fedo.text(), (shown) => shown === text), text);
}
async function connect(page, telegram, bot) {
  assert.deepEqual(await page.evaluate((token) => window.api.tgToken(token), tokenOf(bot)), { ok: true });
  await page.evaluate(() => window.api.tgPair('hello'));
  telegram.code = new URL((await state(page)).pairing.link).searchParams.get('start');
  assert.ok(await until(async () => (await state(page)).owner !== null), 'connected again');
}

for (const [how, cut] of [['disconnected', disconnect], ['switched off', (page) => page.evaluate(() => window.api.tgEnable(false))]]) {
  test(`the document still opens from the main menu once Telegram is ${how} (#191)`, withTelegramDoc('one\n', async (fedo) => {
    const { page } = fedo;
    await cut(page);
    await openList(page);
    const [row, ...others] = await listed(page);
    assert.deepEqual(others, []);
    assert.match(row, /^Doc\.md \/ Saved: /);
    assert.doesNotMatch(row, /Only in Telegram|Waiting/);
    await page.keyboard.press('Enter');
    assert.equal(await until(() => fedo.text(), (text) => text === 'one'), 'one');
    assert.deepEqual(fedo.errors, []);
  }));
}

test('disconnecting says how many documents are in Telegram alone, and where they open from (#191)', withTelegramDoc('one\n', async (fedo) => {
  const { page } = fedo;
  await page.keyboard.press('Control+,');
  await page.locator('.pref-modal').waitFor();
  await page.locator('.pref-modal button', { hasText: 'Extensions' }).first().click();
  await page.locator('.pref-ext[data-id="telegram"] .pref-link').click();
  await page.locator('.telegram-sheet button', { hasText: 'Disconnect' }).click();
  const said = await page.locator('.dialog').innerText();
  assert.match(said, /only in Telegram: 1\./);
  assert.match(said, /“Open from Telegram…” in the main menu/);
  await page.locator('.dialog button', { hasText: 'Disconnect' }).click();
  assert.ok(await until(async () => (await state(page)).bot === null));
}));

test('without such a document the menu offers nothing once disconnected (#191)', withTelegramDoc('one\n', async (fedo, { id }) => {
  const { page } = fedo;
  fedo.write('doc.md', 'one\n');
  await page.evaluate(([doc, path]) => window.api.tgAdopt(doc, path), [id, fedo.path('doc.md')]);
  await disconnect(page);
  await page.locator('#btn-menu').click();
  await page.locator('.menu .mi').first().waitFor();
  assert.equal(await menuRow(page).count(), 0);
}));

test('the same bot connected again goes on with the same message (#191)', withTelegramDoc('one\n', async (fedo, { telegram, saved }) => {
  const { page } = fedo;
  await disconnect(page);
  await openDoc(fedo, 'one');
  await connect(page, telegram, 7);
  await wait(1500);
  assert.deepEqual(telegram.uploads, []);
  await fedo.caretInFirst();
  await fedo.type(' two');
  await wait(SETTLE);
  await fedo.save();
  assert.equal(saved(), 'one two\n');
  assert.ok(await until(() => telegram.uploads.length > 0));
  assert.deepEqual(telegram.uploads, [{ bot: 7, method: 'editMessageMedia' }]);
}));

test('another bot gets the document too, and it stays in the list (#191)', withTelegramDoc('one\n', async (fedo, { telegram }) => {
  const { page } = fedo;
  await disconnect(page);
  await connect(page, telegram, 8);
  assert.ok(await until(() => telegram.uploads.length > 0));
  await wait(1500);
  assert.deepEqual(telegram.uploads, [{ bot: 8, method: 'sendDocument' }]);
  await disconnect(page);
  await openDoc(fedo, 'one');
}));

test('text typed after disconnecting is kept when the tab closes (#191)', withTelegramDoc('one\n', async (fedo, { saved }) => {
  const { page } = fedo;
  await disconnect(page);
  await openDoc(fedo, 'one');
  await fedo.caretInFirst();
  await fedo.type(' mine');
  await wait(SETTLE);
  await fedo.key('Control+w');
  await until(async () => (await fedo.tabs()).every((tab) => tab.name !== 'Doc'));
  await openDoc(fedo, 'one mine');
  assert.equal(saved(), 'one\n');
}));
