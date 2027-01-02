// The marks of Fedora's changes stay with a document saved in Telegram alone (#193).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rmSync } from 'node:fs';
import { SETTLE, until, wait } from '../helpers/app.mjs';
import { withTelegramDoc } from '../helpers/telegram.mjs';

const MARK = { id: 'mark-1', time: 1, cmd: 'fix', scope: 'block', inline: false, beforeMd: 'won', afterMd: 'one', beforeText: 'won', afterText: 'one', hist: null };
const inFront = (fedo, name) => until(async () => (await fedo.tabs()).find((tab) => tab.active)?.name, (shown) => shown === name);
const stored = (fedo, id) => fedo.page.evaluate((key) => window.api.aiMarksLoad(key), `telegram:${id}`);
/** how many changes the history panel lists; it is closed again */
async function marksListed(page) {
  await page.locator('#btn-history').click();
  await page.locator('.h-tabs [role="tab"]').last().click();
  const count = await until(() => page.locator('.h-ai .fd-it').count(), (n) => n === 1);
  await page.locator('#btn-history').click();
  return count;
}

async function openMarkedDoc(fedo, id, mark = MARK) {
  await fedo.page.evaluate(([key, mark]) => window.api.aiMarksSave(key, [mark]), [`telegram:${id}`, mark]);
  await fedo.page.locator('#btn-menu').click();
  await fedo.page.locator('.menu .mi', { hasText: 'Open from Telegram' }).click();
  await fedo.page.locator('.telegram-open .qo-item').first().waitFor();
  await fedo.key('Enter');
  assert.equal(await inFront(fedo, 'Doc'), 'Doc');
  assert.equal(await marksListed(fedo.page), 1, 'from the Telegram list');
  await wait(SETTLE);
}
async function closeAndBringBack(fedo) {
  await fedo.key('Control+w');
  await until(async () => !(await fedo.tabs()).some((tab) => tab.name === 'Doc'));
  await wait(SETTLE);
  await fedo.key('Control+Shift+t');
  assert.equal(await inFront(fedo, 'Doc'), 'Doc');
}
async function assertMarkIsThere(fedo, id) {
  assert.equal(await marksListed(fedo.page), 1);
  await wait(SETTLE);
  assert.equal((await stored(fedo, id)).length, 1);
  assert.deepEqual(fedo.errors, []);
}

test('the marks are back with Ctrl+Shift+T (#193)', withTelegramDoc('one\n', async (fedo, { id }) => {
  await openMarkedDoc(fedo, id);
  await closeAndBringBack(fedo);
  await assertMarkIsThere(fedo, id);
}));

test('the marks are back with the unsaved text of a closed tab (#193)', withTelegramDoc('one\n\ntwo\n', async (fedo, { id }) => {
  await openMarkedDoc(fedo, id);
  await fedo.page.locator('.pane.active .ProseMirror > p').last().click();
  await fedo.key('End');
  await fedo.type(' more');
  await wait(SETTLE);
  await closeAndBringBack(fedo);
  assert.equal(await fedo.text(), 'one\ntwo more');
  await assertMarkIsThere(fedo, id);
}));

test('the marks are back when Fedo has no copy of the document left (#193)', withTelegramDoc('one\n', async (fedo, { id }) => {
  await openMarkedDoc(fedo, id);
  rmSync(fedo.path(`profile/telegram-docs/${id}.md`));
  await closeAndBringBack(fedo);
  await assertMarkIsThere(fedo, id);
}));

test('the marks go along to another window (#193)', withTelegramDoc('one\n', async (fedo, { id }) => {
  await openMarkedDoc(fedo, id);
  const opens = fedo.app.waitForEvent('window');
  await fedo.page.locator('.tab.active .t-title').click({ button: 'right' });
  await fedo.page.locator('.menu .mi', { hasText: 'Move to new window' }).click();
  const page = await opens;
  await page.waitForFunction(() => window.__nvReady, null, { timeout: 20000 });
  assert.equal(await marksListed(page), 1);
  await wait(SETTLE);
  assert.equal((await stored(fedo, id)).length, 1);
  assert.deepEqual(fedo.errors, []);
}));

test('a mark goes when its text is deleted (#193)', withTelegramDoc('one\n\ntwo\n', async (fedo, { id }) => {
  await openMarkedDoc(fedo, id, { ...MARK, inline: true });
  await fedo.page.locator('.pane.active .ProseMirror > p').first().click({ clickCount: 3 });
  await fedo.key('Delete');
  assert.deepEqual(await until(() => stored(fedo, id), (list) => list.length === 0), []);
  assert.deepEqual(fedo.errors, []);
}));
