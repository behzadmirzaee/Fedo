// The card that finds and replaces, in one document and in all open ones.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { until, wait, withFedo } from '../helpers/app.mjs';

const FILES = { 'a.md': 'One apple, two Apples.\n\nA pineapple.\n', 'b.md': 'Another apple and a pear.\n', 'c.md': 'nothing here\n' };
const options = { files: FILES, open: ['b.md', 'c.md', 'a.md'] };

const count = (page) => page.locator('#find-count').innerText();
const counts = async (page, text) => assert.equal(await until(() => count(page), (now) => now === text), text);
const front = async (fedo) => (await fedo.tabs()).find((tab) => tab.active).name;
const badges = (page) => page.evaluate(() => Object.fromEntries([...document.querySelectorAll('.tab')].map((tab) => [tab.querySelector('.t-title').textContent.trim(), tab.querySelector('.find-bd')?.textContent ?? ''])));
async function find(fedo, text, key = 'Control+f') {
  await fedo.open('a.md');
  await fedo.key(key);
  await fedo.page.locator('#find-q').fill(text);
}
async function searchAll(fedo) {
  await fedo.page.locator('#find-more').click();
  await fedo.page.locator('.menu').getByText('All open documents').click();
}

test('it counts, steps around and minds the case; Escape closes it', withFedo(options, async (fedo) => {
  const { page } = fedo;
  await find(fedo, 'apple');
  await counts(page, '1/3');
  await fedo.key('Enter');
  await counts(page, '2/3');
  await fedo.key('Shift+Enter');
  await fedo.key('Shift+Enter');
  await counts(page, '3/3');
  await page.locator('#find-case').click();
  await counts(page, '2/2');
  await page.locator('#find-q').fill('pear');
  await until(() => page.locator('#find-other').isVisible());
  await page.locator('#find-other').click();
  await counts(page, '1');
  assert.equal((await badges(page))['b.md'], '1');
  await fedo.key('Escape');
  assert.equal(await page.locator('#findbar').isVisible(), false);
  assert.ok(await until(() => page.evaluate(() => document.activeElement.closest('.ProseMirror') !== null)), 'typing goes on in the text');
  await fedo.key('Control+f');
  assert.equal(await page.locator('#find-scope-l').textContent(), 'This document');
  assert.deepEqual(fedo.errors, []);
}));

test('in all open documents the next match can be in another tab', withFedo(options, async (fedo) => {
  const { page } = fedo;
  await find(fedo, 'apple');
  await searchAll(fedo);
  await until(async () => (await badges(page))['a.md'] === '3');
  assert.deepEqual(await badges(page), { 'a.md': '3', 'b.md': '1', 'c.md': '' });
  await fedo.key('Shift+Enter');
  await until(async () => (await front(fedo)) === 'b.md');
  assert.equal(await front(fedo), 'b.md');
  await counts(page, '1/4');
  await fedo.key('Enter');
  await until(async () => (await front(fedo)) === 'a.md');
  assert.equal(await front(fedo), 'a.md');
  await counts(page, '2/4');
  assert.deepEqual(fedo.errors, []);
}));

test('it replaces one, then all, and takes that back', withFedo(options, async (fedo) => {
  const { page } = fedo;
  await find(fedo, 'apple', 'Control+h');
  await counts(page, '1/3');
  await page.locator('#find-r').fill('fig');
  await page.locator('.fb-pri').click();
  assert.match(await fedo.text(), /^One fig, two Apples\./);
  await counts(page, '1/2');
  await page.locator('.fb-sec').click();
  await fedo.press('Replace all');
  await until(async () => (await fedo.text()).includes('pinefig'));
  assert.equal(await fedo.text(), 'One fig, two figs.\nA pinefig.');
  await page.locator('.toast-btn').click();
  assert.equal(await until(() => fedo.text(), (text) => text.includes('pineapple')), 'One fig, two Apples.\nA pineapple.');
  await fedo.type('x');
  await page.locator('#find-q').click();
  await searchAllFromPanel(page);
  await page.locator('.fb-sec').click();
  await fedo.press('Replace all');
  await until(async () => (await fedo.toasts()).length);
  await fedo.open('b.md');
  assert.equal(await fedo.text(), 'Another fig and a pear.');
  assert.deepEqual(fedo.errors, []);
}));
async function searchAllFromPanel(page) {
  await page.locator('#find-scope-dd').click();
  await page.locator('.menu').getByText('All open documents').click();
}

test('a ready-made fix works on the document, and nothing is replaced in safe mode', withFedo({ files: { 'a.md': 'two  spaces   here\n' } }, async (fedo) => {
  const { page } = fedo;
  await fedo.key('Control+h');
  await page.locator('#find-presets').click();
  await page.locator('.menu').getByText('Remove duplicate spaces').first().click();
  await fedo.press('Apply');
  assert.equal(await until(() => fedo.text(), (text) => text === 'two spaces here'), 'two spaces here');
  await fedo.key('Escape');
  await fedo.key('F8');
  await wait(200);
  await fedo.key('Control+h');
  assert.equal(await page.locator('#findbar').evaluate((card) => card.classList.contains('rep')), false);
  assert.equal(await page.locator('#find-rep-toggle').isVisible(), false);
  assert.deepEqual(fedo.errors, []);
}));
