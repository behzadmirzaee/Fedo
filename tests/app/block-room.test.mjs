// The width a person chooses for one block while the page width is smart.
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Fedo, until, wait } from '../helpers/app.mjs';
import { picture } from '../helpers/picture.mjs';

const running = new Set();
const start = async (options) => { const fedo = await Fedo.start(options); running.add(fedo); return fedo; };
after(async () => { for (const fedo of running) await fedo.quit(); });

const TABLE = '| One | Two |\n| --- | --- |\n| a | b |';
const DOCUMENT = ['text', TABLE, '![](wide.png)', '```js\nconst a = 1;\n```', '```mermaid\nflowchart LR\n  a --> b\n```', '$$\na = b\n$$', 'end\n'].join('\n\n');
const FILES = { 'a.md': DOCUMENT, 'wide.png': picture(1600, 900) };
const settings = { smartWidth: true, sidebar: false };
const TEXT = 578, WIDE = 1200;

const block = (fedo, name) => fedo.page.locator(`.pane.active .milkdown-${name}`);
const widthOf = (locator) => locator.evaluate((node) => Math.round(node.getBoundingClientRect().width));
const isWide = (locator) => until(async () => await widthOf(locator) > WIDE);
const isText = (locator) => until(async () => await widthOf(locator) === TEXT);
const pick = async (fedo, name) => { await fedo.page.locator('.menu .mi', { hasText: name }).click(); };
const kept = (fedo) => JSON.parse(readFileSync(join(fedo.profile, 'settings.json'), 'utf8')).blockWidths ?? {};
async function resize(fedo) {
  await fedo.app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0].setSize(1400, 1000); });
  await wait(400);
}
async function selectColumn(fedo) {
  const table = block(fedo, 'table-block');
  await table.locator('th').first().click();
  await table.locator('th').first().hover();
  await wait(200);
  await table.locator('[data-role="col-drag-handle"]').click({ force: true });
}

test('a picture, code, a diagram and a formula each have the button', async () => {
  const fedo = await start({ files: FILES, open: ['a.md'], settings });
  await resize(fedo);
  const image = block(fedo, 'image-block'), code = block(fedo, 'code-block');
  await image.locator('img').click();
  await fedo.page.locator('.fd-img-room').click();
  await pick(fedo, 'Same as the text');
  assert.ok(await isText(image));
  assert.equal(await until(() => image.locator('img').evaluate((img) => Math.round(img.getBoundingClientRect().height) === Math.round(578 * 9 / 16))), true);
  for (const [i, button] of [[0, '.cb-acts .cb-room'], [1, '.cb-acts .cb-room'], [2, '.cb-room-f']]) {
    await code.nth(i).scrollIntoViewIfNeeded();
    await code.nth(i).hover();
    await code.nth(i).locator(button).click();
    await pick(fedo, 'Wide');
    assert.ok(await isWide(code.nth(i)), `block ${String(i)}`);
  }
  await code.nth(0).locator('.cb-acts .cb-room').click();
  assert.equal(await fedo.page.locator('.menu .mi.checked .lb').evaluate((label) => label.firstChild.textContent), 'Wide');
  await pick(fedo, 'Automatic');
  assert.ok(await isText(code.nth(0)));
  assert.equal(await fedo.page.evaluate(() => document.querySelector('.tab.active')?.classList.contains('dirty') ?? false), false);
  assert.equal(fedo.read('a.md'), DOCUMENT);
  assert.deepEqual(fedo.errors, []);
});

test('a table has it in the column tools and in the bar of the whole table, and it is there after a restart', async () => {
  const fedo = await start({ files: { 'a.md': `text\n\n${TABLE}\n\nend\n` }, settings });
  await resize(fedo);
  const table = block(fedo, 'table-block');
  await selectColumn(fedo);
  await table.locator('[data-nv="nv_table_room"]').click();
  await pick(fedo, 'Wide');
  assert.ok(await isWide(table));
  assert.ok(await until(() => table.locator('table.children').evaluate((node) => node.getBoundingClientRect().width > 1200)), 'the columns fill it');
  // the bar of the whole table
  await fedo.page.locator('.pane.active .ProseMirror > p', { hasText: 'end' }).click();
  await table.hover();
  await wait(300);
  await fedo.page.locator('.pane.active .milkdown-block-handle .operation-item').last().click();
  const bar = fedo.page.locator('.whole-table-bar');
  await bar.locator('.wt-room').click();
  await pick(fedo, 'Same as the text');
  assert.ok(await isText(table));
  await bar.locator('.wt-room').click();
  await pick(fedo, 'Wide');
  assert.ok(await isWide(table));
  // renaming a heading does not lose it
  await table.locator('th').first().click();
  await fedo.key('End');
  await fedo.type(' more');
  await fedo.save();
  assert.ok(await isWide(table));
  assert.ok(await until(() => Object.values(kept(fedo)).length === 1));
  await wait(500);
  const { profile, dir: folder } = fedo;
  await fedo.quit({ keep: true });
  const again = await start({ open: ['a.md'], profile, folder });
  await resize(again);
  assert.ok(await isWide(block(again, 'table-block')));
  assert.deepEqual(again.errors, []);
});

test('it is still there after a change in the source', async () => {
  const fedo = await start({ files: FILES, open: ['a.md'], settings });
  await resize(fedo);
  const table = block(fedo, 'table-block');
  await selectColumn(fedo);
  await table.locator('[data-nv="nv_table_room"]').click();
  await pick(fedo, 'Wide');
  assert.ok(await isWide(table));
  await fedo.key('Control+/');
  await fedo.page.locator('.pane.active .source .cm-content').click();
  await fedo.key('Control+Home');
  await fedo.type('new line\n\n');
  await fedo.key('Control+/');
  assert.ok(await until(async () => (await fedo.text()).startsWith('new line')));
  assert.ok(await isWide(table));
  assert.deepEqual(fedo.errors, []);
});

test('without the smart width there is no such button', async () => {
  const fedo = await start({ files: FILES, open: ['a.md'], settings: { ...settings, smartWidth: false } });
  await resize(fedo);
  await block(fedo, 'image-block').locator('img').click();
  assert.equal(await fedo.page.locator('.fd-img-room').isVisible(), false);
  assert.equal(await fedo.page.locator('.cb-room').first().isVisible(), false);
});

test('a document that has no file keeps it over a restart, and when it is saved', async () => {
  const fedo = await start({ files: {}, settings });
  await resize(fedo);
  await fedo.page.locator('.pane.active .ProseMirror').click();
  await fedo.type('```js ');
  await fedo.type('const a = 1;');
  const code = block(fedo, 'code-block');
  await code.hover();
  await code.locator('.cb-acts .cb-room').click();
  await pick(fedo, 'Wide');
  assert.ok(await isWide(code));
  await until(() => Object.values(kept(fedo)).length === 1);
  await wait(1200);
  const { profile, dir: folder } = fedo;
  await fedo.closeWindow();
  const again = await start({ open: [], profile, folder });
  await resize(again);
  assert.ok(await isWide(block(again, 'code-block')));
  assert.deepEqual(again.errors, []);
});

test('an HTML file has the chosen widths', async () => {
  const fedo = await start({ files: FILES, open: ['a.md'], settings });
  await resize(fedo);
  const code = block(fedo, 'code-block').first();
  await code.hover();
  await code.locator('.cb-acts .cb-room').click();
  await pick(fedo, 'Wide');
  const image = block(fedo, 'image-block');
  await image.locator('img').click();
  await fedo.page.locator('.fd-img-room').click();
  await pick(fedo, 'Same as the text');
  await fedo.key('Control+Shift+s');
  await fedo.page.locator('.sv-fmt[data-ext="html"]').click();
  await fedo.page.locator('.save-modal .btn.primary').click();
  await until(() => existsSync(fedo.path('a.html')), Boolean, 20000);
  await wait(500);
  const page = fedo.read('a.html');
  assert.match(page, /<pre[^>]*data-wide="full"/);
  assert.doesNotMatch(page, /<figure[^>]*data-wide/);
});
