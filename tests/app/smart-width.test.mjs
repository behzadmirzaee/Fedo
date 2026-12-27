// The smart page width: readable text, and more room for the blocks that need it.
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Fedo, openSettings, until, wait } from '../helpers/app.mjs';
import { picture } from '../helpers/picture.mjs';

const running = new Set();
const start = async (options) => { const fedo = await Fedo.start(options); running.add(fedo); return fedo; };
after(async () => { for (const fedo of running) await fedo.quit(); });

const row = (cells) => `| ${cells.join(' | ')} |\n`;
const table = (columns) => row(Array.from({ length: columns }, (_, i) => `Heading ${i}`)) + row(Array(columns).fill('---')) + row(Array(columns).fill('some words'));
const DOCUMENT = [
  'A paragraph of text. '.repeat(20), table(2), table(8), '![](wide.png)', '![](tall.png)', '![](small.png)',
  '```js\nconst a = 1;\n```', `\`\`\`js\nconst long = '${'x'.repeat(90)}';\n\`\`\``, `\`\`\`text\n${'words '.repeat(40)}\n\`\`\``,
  `\`\`\`mermaid\nflowchart LR\n${Array.from({ length: 9 }, (_, i) => `  a${i}[Step number ${i}] --> a${i + 1}[Step number ${i + 1}]`).join('\n')}\n\`\`\``,
  '```mermaid\nflowchart LR\n  a --> b\n```',
  `$$\n${Array.from({ length: 24 }, (_, i) => `x_{${i}}^2`).join(' + ')}\n$$`, '$$\na = b\n$$', `- item\n\n  ${table(8).trim().replaceAll('\n', '\n  ')}`, 'end\n',
].join('\n\n');
const NAMES = ['text', 'smallTable', 'bigTable', 'widePicture', 'tallPicture', 'smallPicture', 'shortCode', 'longCode', 'plainText', 'bigDiagram', 'smallDiagram', 'longFormula', 'shortFormula', 'listTable', 'end'];
const FILES = { 'a.md': DOCUMENT, 'wide.png': picture(1600, 900), 'tall.png': picture(900, 1600), 'small.png': picture(200, 100) };
const open = ['a.md'];

/** every block's step and place, by name */
const blocks = (fedo) => fedo.page.evaluate((names) => {
  const pane = document.querySelector('.pane.active').getBoundingClientRect();
  return Object.fromEntries([...document.querySelectorAll('.pane.active .ProseMirror > *')].map((block, i) => {
    const box = block.getBoundingClientRect();
    return [names[i], { step: block.dataset.wide ?? null, width: Math.round(box.width), middle: Math.round(box.left + box.width / 2 - pane.left), left: Math.round(box.left - pane.left), right: Math.round(pane.right - box.right) }];
  }));
}, NAMES);
async function resize(fedo, width, height = 900) {
  await fedo.app.evaluate(({ BrowserWindow }, size) => { BrowserWindow.getAllWindows()[0].setSize(...size); }, [width, height]);
  await wait(400);
}
/** goes through the document, so its diagrams and formulas are drawn */
async function readThrough(fedo) {
  await fedo.page.evaluate(async () => {
    const pane = document.querySelector('.pane.active');
    for (let y = 0; y < pane.scrollHeight; y += 300) { pane.scrollTop = y; await new Promise((done) => { setTimeout(done, 60); }); }
  });
  await until(async () => (await blocks(fedo)).bigDiagram?.step, Boolean);
  await wait(300);
}
const pageWidth = (fedo) => fedo.page.evaluate(() => document.documentElement.style.getPropertyValue('--page-width'));
const saved = (fedo) => JSON.parse(readFileSync(join(fedo.profile, 'settings.json'), 'utf8'));

test('only the blocks that need it are wider than the text, and they stay in the middle', async () => {
  const fedo = await start({ files: FILES, open, settings: { smartWidth: true, sidebar: false } });
  await resize(fedo, 1400);
  await readThrough(fedo);
  const now = await blocks(fedo);
  assert.equal(now.text.width, 578);
  for (const name of ['smallTable', 'tallPicture', 'smallPicture', 'shortCode', 'plainText', 'smallDiagram', 'shortFormula', 'listTable', 'end']) assert.equal(now[name].width, 578, name);
  assert.equal(now.widePicture.width, 867);
  for (const name of ['bigTable', 'longCode', 'bigDiagram', 'longFormula']) assert.ok(now[name].width > 800, `${name}: ${now[name].width}`);
  for (const [name, { middle, left, right }] of Object.entries(now)) {
    assert.ok(Math.abs(middle - now.text.middle) <= 1, name);
    assert.ok(left >= 70 && right >= 70, `${name}: ${left}, ${right}`);
  }
  assert.equal(await fedo.page.evaluate(() => Math.round(document.querySelector('.milkdown-image-block img').getBoundingClientRect().height)), Math.round(867 * 9 / 16));
  assert.deepEqual(fedo.errors, []);
});

test('wide blocks stay inside a narrow window, a zoomed page and one half of a split window', async () => {
  const fedo = await start({ files: { ...FILES, 'b.md': 'second\n' }, open: ['b.md', 'a.md'], settings: { smartWidth: true, sidebar: false } });
  await resize(fedo, 1400);
  await readThrough(fedo);
  await resize(fedo, 900);
  const narrow = await blocks(fedo);
  assert.equal(narrow.text.width, 578);
  const inside = (now) => { for (const [name, { left, right }] of Object.entries(now)) assert.ok(left >= 60 && right >= 60, `${name}: ${left}, ${right}`); };
  inside(narrow);
  assert.ok(narrow.bigTable.width > 700);
  await resize(fedo, 1400);
  for (let i = 0; i < 4; i++) await fedo.key('Control+=');
  await wait(400);
  const zoomed = await blocks(fedo);
  assert.ok(zoomed.text.width > 650 && zoomed.bigTable.width > zoomed.text.width);
  inside(zoomed);
  await fedo.key('Control+0');
  await fedo.page.locator('.tab', { hasText: 'b.md' }).click({ button: 'right' });
  await fedo.page.getByText('Open beside current').click();
  await until(() => fedo.page.evaluate(() => document.body.classList.contains('split-on')));
  await fedo.page.locator('.tab', { hasText: 'a.md' }).click();
  await wait(400);
  inside(await blocks(fedo));
  assert.deepEqual(fedo.errors, []);
});

test('a table being written in grows once it needs more room', async () => {
  const fedo = await start({ files: { 'a.md': table(4) + '\nend\n' }, settings: { smartWidth: true, sidebar: false } });
  await resize(fedo, 1400);
  const step = () => fedo.page.evaluate(() => document.querySelector('.milkdown-table-block').dataset.wide ?? null);
  assert.equal(await step(), null);
  await fedo.page.locator('.milkdown-table-block th').first().click();
  await fedo.key('End');
  await fedo.type(' that is now much longer than before');
  assert.equal(await until(step), 'mid');
  assert.deepEqual(fedo.errors, []);
});

test('who had Fedo before keeps the page width; a new install starts with the smart one', async () => {
  const old = await start({ files: FILES, open, settings: { pageWidth: 1000 } });
  assert.equal(await pageWidth(old), '1000px');
  assert.equal((await blocks(old)).bigTable.step, null);
  await openSettings(old, 'font');
  assert.equal(await old.page.locator('.pref-seg button.on').innerText(), 'Medium');

  const folder = mkdtempSync(join(tmpdir(), 'fedo-test-'));
  const profile = join(folder, 'profile');
  mkdirSync(profile);
  writeFileSync(join(profile, 'settings.json'), '{}');
  const fresh = await start({ files: { 'a.md': 'text\n' }, profile, folder });
  assert.equal(await pageWidth(fresh), '706px');
  assert.equal(await until(() => saved(fresh).smartWidth), true);
});

test('smart is one of the page widths in the settings', async () => {
  const fedo = await start({ files: FILES, open });
  await openSettings(fedo, 'font');
  await fedo.page.locator('.pref-seg button', { hasText: 'Smart' }).click();
  assert.equal(await pageWidth(fedo), '706px');
  assert.equal(await until(() => saved(fedo).smartWidth), true);
  await fedo.page.locator('.pref-seg button', { hasText: 'Narrow' }).click();
  assert.equal(await pageWidth(fedo), '720px');
  await until(async () => (await blocks(fedo)).bigTable.step === null);
  assert.equal((await blocks(fedo)).bigTable.step, null);
  assert.equal(await until(() => saved(fedo).smartWidth === false), true);
  assert.deepEqual(fedo.errors, []);
});

test('in the size panel a number turns smart off, and its button turns it on again', async () => {
  const fedo = await start({ files: FILES, open, settings: { smartWidth: true } });
  await fedo.page.locator('#st-size').click();
  const smart = fedo.page.locator('.sp-smart'), width = fedo.page.locator('.sp-row', { has: smart });
  assert.equal(await smart.getAttribute('aria-pressed'), 'true');
  await width.locator('.sp-btn[title="More"], .sp-btn').first().click();
  assert.equal(await smart.getAttribute('aria-pressed'), 'false');
  assert.ok(['746px', '666px'].includes(await pageWidth(fedo)), await pageWidth(fedo));
  await smart.click();
  assert.equal(await pageWidth(fedo), '706px');
  // the number follows the text size
  await fedo.page.locator('.sp-row').first().locator('.sp-btn').first().click();
  const size = await fedo.page.evaluate(() => parseFloat(document.documentElement.style.getPropertyValue('--text-size')));
  assert.notEqual(size, 17);
  assert.equal(await pageWidth(fedo), `${size * 34 + 128}px`);
  assert.equal(await width.locator('.sp-val').innerText(), String(size * 34 + 128));
  assert.deepEqual(fedo.errors, []);
});

test('an HTML file made from it has the same wide blocks', async () => {
  const fedo = await start({ files: FILES, open, settings: { smartWidth: true, sidebar: false } });
  await resize(fedo, 1400);
  await readThrough(fedo);
  await fedo.key('Control+Shift+s');
  await fedo.page.locator('.sv-fmt[data-ext="html"]').click();
  await fedo.page.locator('.save-modal .btn.primary').click();
  await until(() => existsSync(fedo.path('a.html')), Boolean, 20000);
  await wait(500);
  const widths = await fedo.app.evaluate(async ({ BrowserWindow }, path) => {
    const window = new BrowserWindow({ show: false, width: 1400, height: 900, useContentSize: true });
    try {
      await window.loadFile(path);
      return await window.webContents.executeJavaScript('[...document.querySelectorAll("article > *")].map((block) => [Math.round(block.getBoundingClientRect().width), block.getBoundingClientRect().left])');
    } finally { window.destroy(); }
  }, fedo.path('a.html'));
  const by = Object.fromEntries(widths.map(([width], i) => [NAMES[i], width]));
  assert.equal(by.text, 578);
  assert.equal(by.smallTable, 578);
  assert.equal(by.widePicture, 867);
  for (const name of ['bigTable', 'longCode', 'bigDiagram']) assert.ok(by[name] > 800, `${name}: ${by[name]}`);
  assert.ok(widths.every(([, left]) => left >= 0));
});
