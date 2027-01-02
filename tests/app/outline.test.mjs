// The outline in the sidebar, and the keys that jump between headings.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { until, wait, withFedo } from '../helpers/app.mjs';

const filler = (name) => Array.from({ length: 12 }, (_, i) => `${name} paragraph ${i}. ${'Some words here. '.repeat(12)}`).join('\n\n');
const DOCUMENT = ['# The title', filler('intro'), '## Alpha', filler('alpha'), '### Alpha one', filler('one'), '### Alpha two', filler('two'), '## Beta', filler('beta'), '### Beta one', filler('last')].join('\n\n') + '\n';
const options = { files: { 'a.md': DOCUMENT }, settings: { sidebar: true, sideOutline: true } };

const rows = (page) => page.evaluate(() => [...document.querySelectorAll('.outline-item')].map((row) => ({
  key: row.querySelector('.ol-key')?.textContent ?? '', name: row.lastElementChild.textContent, kind: /k-(\w+)/.exec(row.className)[1], shut: row.classList.contains('shut'), on: row.classList.contains('on'),
})));
const marked = async (page) => (await rows(page)).find((row) => row.on)?.name;
const openNames = async (page) => (await rows(page)).filter((row) => !row.shut).map((row) => row.name);
const isMarked = async (page, name) => assert.equal(await until(() => marked(page), (now) => now === name), name);
/** how far a heading is from the top of the page */
const distance = (page, name) => page.evaluate((text) => {
  const heading = [...document.querySelectorAll('.pane.active :is(h1, h2, h3)')].find((h) => h.textContent === text);
  return Math.round(heading.getBoundingClientRect().top - document.querySelector('.pane.active').getBoundingClientRect().top);
}, name);
const atTop = (page, name) => until(() => distance(page, name), (top) => top >= 0 && top < 60).then((top) => assert.ok(top >= 0 && top < 60, `${name} is at ${top}`));

test('the outline numbers the headings, follows the page and goes where a press says', withFedo(options, async (fedo) => {
  const { page } = fedo;
  assert.deepEqual((await rows(page)).map(({ key, name, kind }) => [key, name, kind]), [
    ['1', 'The title', 'title'], ['2', 'Alpha', 'main'], ['2.1', 'Alpha one', 'sub'], ['2.2', 'Alpha two', 'sub'], ['3', 'Beta', 'main'], ['3.1', 'Beta one', 'sub'],
  ]);
  await isMarked(page, 'The title');
  assert.deepEqual(await openNames(page), ['The title', 'Alpha', 'Beta']);
  await page.locator('.outline-item', { hasText: 'Beta' }).first().click();
  await atTop(page, 'Beta');
  await isMarked(page, 'Beta');
  assert.deepEqual(await openNames(page), ['The title', 'Alpha', 'Beta', 'Beta one']);
  await page.mouse.move(5, 5);
  await wait(1600);
  await page.evaluate(() => { [...document.querySelectorAll('.pane.active h3')][1].scrollIntoView(); });
  await isMarked(page, 'Alpha two');
  assert.deepEqual(await openNames(page), ['The title', 'Alpha', 'Alpha one', 'Alpha two', 'Beta']);
  await page.evaluate(() => { const pane = document.querySelector('.pane.active'); pane.scrollTop = pane.scrollHeight; });
  await isMarked(page, 'Beta one');
  assert.deepEqual(fedo.errors, []);
}));

test('the outline follows typing, source mode and its own options', withFedo(options, async (fedo) => {
  const { page } = fedo;
  await page.locator('.pane.active h1').click();
  await fedo.key('End');
  await fedo.type(' again');
  assert.equal(await until(async () => (await rows(page))[0].name, (name) => name === 'The title again'), 'The title again');
  const option = async (label) => {
    await page.locator('#side-outline [title="Outline options"]').click();
    await page.locator('.menu').getByText(label, { exact: true }).first().click();
    await fedo.key('Escape');
    await wait(150);
  };
  await option('Keep all subheadings open');
  assert.equal((await openNames(page)).length, 6);
  await option('Show numbers');
  assert.deepEqual((await rows(page)).map((row) => row.key), ['', '', '', '', '', '']);
  await fedo.key('Control+/');
  await until(() => page.locator('.pane.active .cm-content').count());
  await until(async () => (await rows(page)).length === 6);
  await page.locator('.outline-item', { hasText: 'Alpha two' }).click();
  await isMarked(page, 'Alpha two');
  assert.ok(await until(() => page.evaluate(() => document.querySelector('.pane.active').scrollTop > 500)));
  assert.deepEqual(fedo.errors, []);
}));

test('in safe mode the number keys and the arrows jump between headings', withFedo(options, async (fedo) => {
  const { page } = fedo;
  await fedo.key('F8');
  await wait(200);
  await fedo.key('3');
  await atTop(page, 'Beta');
  await isMarked(page, 'Beta');
  await wait(1500);
  for (const key of ['2', '.', '2']) await fedo.key(key);
  await atTop(page, 'Alpha two');
  await isMarked(page, 'Alpha two');
  await fedo.key('ArrowRight');
  await atTop(page, 'Beta');
  await fedo.key('ArrowLeft');
  await atTop(page, 'Alpha two');
  assert.deepEqual(fedo.errors, []);
}));
