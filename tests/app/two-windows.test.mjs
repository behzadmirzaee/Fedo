// Settings with more than one window open (#125).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { secondWindow, until, wait, withFedo } from '../helpers/app.mjs';

const saved = (fedo) => JSON.parse(readFileSync(join(fedo.profile, 'settings.json'), 'utf8'));
const fontSize = (page) => page.evaluate(() => getComputedStyle(document.querySelector('.ProseMirror p, .ProseMirror')).fontSize);
/** smaller text with the slider of the size popover */
async function smaller(page, times) {
  await page.locator('#st-size').click();
  await page.locator('.size-panel input').first().focus();
  for (let i = 0; i < times; i++) await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('Escape');
}

for (const [what, act] of [
  ['opening a file', async (fedo, page) => { await fedo.app.evaluate(({ BrowserWindow }, path) => { BrowserWindow.getAllWindows().sort((a, b) => b.id - a.id)[0].webContents.send('open-path', path); }, fedo.path('b.md')); await wait(900); void page; }],
  ['closing it', async (fedo) => { await fedo.app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows().sort((a, b) => b.id - a.id)[0].close(); }); await wait(900); }],
]) {
  test(`a change shows in the other window and survives ${what} there (#125)`, withFedo({ files: { 'a.md': 'text\n', 'b.md': 'other\n' }, open: ['a.md'] }, async (fedo) => {
    const other = await secondWindow(fedo);
    assert.equal(await fontSize(other), '17px');
    await smaller(fedo.page, 3);
    assert.ok(await until(async () => saved(fedo).fontSize === 14), `saved: ${saved(fedo).fontSize}`);
    assert.equal(await until(() => fontSize(other), (size) => size === '14px'), '14px');
    await act(fedo, other);
    assert.equal(saved(fedo).fontSize, 14);
    if (what === 'opening a file') assert.deepEqual(saved(fedo).recent.map((file) => file.path.split(/[\\/]/).pop()).sort(), ['a.md', 'b.md']);
    assert.deepEqual(fedo.errors, []);
  }));
}

test('hiding the sidebar in one window leaves the other alone (#125)', withFedo({ files: { 'a.md': 'text\n' } }, async (fedo) => {
  const other = await secondWindow(fedo);
  const shown = (page) => page.evaluate(() => document.querySelector('#sidebar').offsetWidth > 40);
  const before = await shown(other);
  await fedo.key('Control+Shift+l');
  await wait(900);
  assert.equal(await shown(other), before);
}));
