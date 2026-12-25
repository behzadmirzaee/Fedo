// A small window: what is in the panels and windows stays inside them, and can be reached (#168).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Fedo, until, wait } from '../helpers/app.mjs';
import { picture } from '../helpers/picture.mjs';

const LANGUAGES = ['en', 'fa'];
const TELEGRAM = { enabled: true, scope: 'mine', bot: 'fedo_bot', owner: 'Someone', pairing: null, halted: null, offline: false, retryAt: 0, waiting: 0, lastSentAt: 0, files: [] };

const inWindow = (width, uiLang, files, run) => async () => {
  const fedo = await Fedo.start({ files, open: ['a.md'], settings: { uiLang } });
  try {
    await fedo.app.evaluate(({ BrowserWindow }, size) => { BrowserWindow.getAllWindows()[0].setSize(size, 640); }, width);
    await until(() => fedo.page.evaluate((size) => innerWidth <= size, width));
    await wait(200);
    await run(fedo);
    assert.deepEqual(fedo.errors, []);
  } finally { await fedo.quit(); }
};
/** the visible texts and buttons of `box` that come out of it, or are cut by it, at the sides */
const outside = (fedo, box) => fedo.page.evaluate((selector) => {
  const node = [...document.querySelectorAll(selector)].at(-1);
  const edge = node.getBoundingClientRect();
  const past = (rect) => rect.width > 0 && (rect.left < Math.max(edge.left, 0) - 0.5 || rect.right > Math.min(edge.right, innerWidth) + 0.5);
  const cut = (item) => item.scrollWidth > item.clientWidth + 1 && getComputedStyle(item).overflowX !== 'visible' && getComputedStyle(item).textOverflow !== 'ellipsis';
  return [node, ...node.querySelectorAll('*')].filter((item) => item.checkVisibility() && (past(item.getBoundingClientRect()) || cut(item))).map((item) => `${item.className} ${item.textContent.slice(0, 30)}`);
}, box);
const nothingOutside = async (fedo, box) => { assert.deepEqual(await outside(fedo, box), [], box); };
async function openSettings(fedo, page) {
  await fedo.key('Control+,');
  await fedo.page.locator(`.pref-nav-row[data-id="${page}"]`).click();
  await wait(150);
}

for (const uiLang of LANGUAGES) {
  for (const width of [420, 640]) {
    test(`the history lies over the document in a window of ${width}, in ${uiLang} (#168)`, inWindow(width, uiLang, { 'a.md': 'some text\n' }, async (fedo) => {
      const before = await fedo.page.locator('#sheet').boundingBox();
      await fedo.key('Control+Shift+h');
      await fedo.page.locator('.h-detail').waitFor();
      await nothingOutside(fedo, '#history');
      assert.deepEqual(await fedo.page.locator('#sheet').boundingBox(), before);
      await fedo.page.locator('#history .h-head button').last().click();
      assert.ok(await fedo.page.locator('#history').isHidden());
    }));
  }

  test(`the theme gallery has its filters on a page of their own, in ${uiLang} (#168)`, inWindow(420, uiLang, { 'a.md': 'some text\n' }, async (fedo) => {
    const { page } = fedo;
    await openSettings(fedo, 'look');
    await page.locator('.pref-theme.more').click();
    await nothingOutside(fedo, '.theme-gallery');
    assert.equal(await page.locator('.tg-tile').first().isVisible(), false);
    const first = await page.locator('.tg-card').evaluateAll((cards) => cards.filter((card) => card.offsetTop === cards[0].offsetTop).length);
    assert.equal(first, 3);

    await page.locator('.tg-filter').click();
    await nothingOutside(fedo, '.theme-gallery');
    assert.ok(await page.locator('.theme-gallery .tg-body').evaluate((body) => body.scrollHeight <= body.clientHeight), 'all the filters are in view');
    await page.locator('.tg-tile').nth(8).click();
    await page.locator('.tg-feat').first().click();
    const said = await page.locator('.tg-show').innerText();
    await page.locator('.tg-show').click();
    assert.ok(said.includes((await page.locator('.tg-count').innerText()).split(' ')[0]), said);
    assert.match(await page.locator('.tg-num').innerText(), /^[2۲]$/);
    await page.locator('.tg-sort').click();
    await nothingOutside(fedo, '.menu');
    await fedo.key('Escape');

    await page.locator('.tg-top .tg-clear').click();
    assert.ok(await page.locator('.tg-num').isHidden());
    // Escape goes back one step at a time
    await page.locator('.tg-filter').click();
    await fedo.key('Escape');
    assert.ok(await page.locator('.tg-card').first().isVisible());
    await fedo.key('Escape');
    assert.equal(await page.locator('.theme-gallery').count(), 0);
  }));

  test(`the names of the characters keep apart, in ${uiLang} (#168)`, inWindow(780, uiLang, { 'a.md': 'some text\n' }, async (fedo) => {
    await openSettings(fedo, 'ai');
    await fedo.page.locator('.pref-hero .pref-btn').first().click();
    const names = await fedo.page.locator('.pref-character > span:last-child').evaluateAll((spans) => spans.map((span) => {
      const range = document.createRange();
      range.selectNodeContents(span);
      const { left, right, top } = range.getBoundingClientRect();
      return { left, right, top };
    }));
    for (const one of names) for (const other of names) if (one.top === other.top && one.left < other.left) assert.ok(other.left - one.right >= 8, `${other.left - one.right} between two names`);
  }));

  test(`settings, the save window and the image editor fit, in ${uiLang} (#168)`, inWindow(420, uiLang, { 'a.md': 'text\n\n![](pic.png)\n', 'pic.png': picture() }, async (fedo) => {
    const { page } = fedo;
    const send = (channel, value) => fedo.app.evaluate(({ BrowserWindow }, [name, data]) => { BrowserWindow.getAllWindows()[0].webContents.send(name, data); }, [channel, value]);
    await send('update-state', { status: 'available', version: '10.12.10', current: '3.6.0' });
    for (const id of ['look', 'write', 'ai', 'about']) {
      await openSettings(fedo, id);
      await nothingOutside(fedo, '.pref-body');
      await fedo.key('Escape');
    }

    await fedo.answer('tg:state', (state) => state, TELEGRAM);
    await send('tg-state', TELEGRAM);
    await fedo.key('Control+Shift+s');
    await page.locator('.sv-quick').waitFor();
    await nothingOutside(fedo, '.sv-quick');
    await fedo.key('Escape');

    await page.locator('.pane.active .milkdown-image-block').click({ button: 'right' });
    await page.locator('.menu .mi', { hasText: uiLang === 'en' ? 'Edit' : 'ویرایش' }).first().click();
    await page.locator('.ie-wedge').waitFor();
    for (const tool of await page.locator('.ie-ib').all()) {
      await tool.click();
      if (await page.locator('.ie-wedge').count()) await nothingOutside(fedo, '.ie-wedge');
      const { x, width } = await page.locator('.ie-sheet').boundingBox();
      const last = await page.locator('.ie-row').last().evaluate((row) => [...row.children].map((child) => child.getBoundingClientRect()).map((rect) => [rect.left, rect.right]));
      assert.ok(last.every(([left, right]) => left >= x && right <= x + width), JSON.stringify(last));
    }
  }));
}
