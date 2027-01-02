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
  'A paragraph of text. '.repeat(20), table(2), 'between', table(8), '![](wide.png)', '![](tall.png)', '![](small.png)',
  '```js\nconst a = 1;\n```', `\`\`\`js\nconst long = '${'x'.repeat(90)}';\n\`\`\``, `\`\`\`text\n${'words '.repeat(40)}\n\`\`\``,
  `\`\`\`mermaid\nflowchart LR\n${Array.from({ length: 9 }, (_, i) => `  a${i}[Step number ${i}] --> a${i + 1}[Step number ${i + 1}]`).join('\n')}\n\`\`\``,
  '```mermaid\nflowchart LR\n  a --> b\n```',
  `$$\n${Array.from({ length: 24 }, (_, i) => `x_{${i}}^2`).join(' + ')}\n$$`, '$$\na = b\n$$', `- item\n\n  ${table(8).trim().replaceAll('\n', '\n  ')}`, 'end\n',
].join('\n\n');
const NAMES = ['text', 'smallTable', 'between', 'bigTable', 'widePicture', 'tallPicture', 'smallPicture', 'shortCode', 'longCode', 'plainText', 'bigDiagram', 'smallDiagram', 'longFormula', 'shortFormula', 'listTable', 'end'];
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
/** the slider for the length of a line, of the kind of page that is on */
const shownLine = (fedo) => fedo.page.locator('.pref-slider:visible', { hasText: 'Line length' });
const saved = (fedo) => JSON.parse(readFileSync(join(fedo.profile, 'settings.json'), 'utf8'));

test('only the blocks that need it are wider than the text, and they stay in the middle', async () => {
  const fedo = await start({ files: FILES, open, settings: { smartWidth: true, sidebar: false } });
  await resize(fedo, 1400);
  await readThrough(fedo);
  const now = await blocks(fedo);
  assert.equal(now.text.width, 578);
  for (const name of ['smallTable', 'tallPicture', 'smallPicture', 'shortCode', 'plainText', 'smallDiagram', 'shortFormula', 'end']) assert.equal(now[name].width, 578, name);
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

/** the tables of the page: the step and the width of each, and how far its middle is from the middle of the text */
const tables = (fedo) => fedo.page.evaluate(() => {
  const text = document.querySelector('.pane.active .ProseMirror > p').getBoundingClientRect();
  return [...document.querySelectorAll('.pane.active .milkdown-table-block')].map((block) => {
    const { left, width } = block.getBoundingClientRect();
    return { step: block.dataset.wide ?? null, width: Math.round(width), off: Math.round(left + width / 2 - text.left - text.width / 2) };
  });
});
const indented = (text, by) => text.trimEnd().split('\n').map((line) => by + line).join('\n');

test('tables that follow each other are as wide as the widest of them; text between them parts them', async () => {
  const fedo = await start({ files: { 'a.md': ['text', table(2), table(8), 'between', table(2), 'end\n'].join('\n\n') }, settings: { smartWidth: true, sidebar: false } });
  await resize(fedo, 1400);
  const [first, second, third] = await tables(fedo);
  assert.ok(second.width > 800);
  assert.equal(first.width, second.width);
  assert.equal(third.width, 578);
  assert.deepEqual(fedo.errors, []);
});

test('a table in a list or a quote gets room too, in the middle of the text', async () => {
  const document = ['text', `- item\n\n${indented(table(8), '  ')}\n\n  - deeper\n\n${indented(table(8), '    ')}`, `> quote\n>\n${indented(table(8), '> ')}`, `- item\n\n${indented(table(2), '  ')}`, 'end\n'].join('\n\n');
  const fedo = await start({ files: { 'a.md': document }, settings: { smartWidth: true, sidebar: false } });
  await resize(fedo, 1400);
  const [inList, deeper, inQuote, small] = await tables(fedo);
  for (const one of [inList, deeper, inQuote]) { assert.ok(one.width > 800, String(one.width)); assert.ok(Math.abs(one.off) <= 1, String(one.off)); }
  assert.equal(deeper.width, inList.width);
  assert.equal(small.step, null);
  assert.ok(small.width < 578);
  assert.deepEqual(fedo.errors, []);
});

test('a table being written in keeps its width, and gets the room it needs once the caret leaves it', async () => {
  const fedo = await start({ files: { 'a.md': table(4) + '\nend\n' }, settings: { smartWidth: true, sidebar: false } });
  await resize(fedo, 1400);
  const step = () => fedo.page.evaluate(() => document.querySelector('.milkdown-table-block').dataset.wide ?? null);
  assert.equal(await step(), null);
  await fedo.page.locator('.milkdown-table-block th').first().click();
  await fedo.key('End');
  await fedo.type(' that is now much longer than before');
  await wait(400);
  assert.equal(await step(), null);
  assert.equal((await tables(fedo))[0].width, 578);
  await fedo.page.locator('.milkdown-table-block th').nth(1).click();
  await wait(300);
  assert.equal(await step(), null, 'another cell of the same table');
  await fedo.page.locator('.ProseMirror > p', { hasText: 'end' }).click();
  assert.equal(await until(step), 'mid');
  assert.ok(await until(async () => (await tables(fedo))[0].width === 867), 'and its columns fill it');
  assert.deepEqual(fedo.errors, []);
});

test('who had Fedo before keeps the page width; a new install starts with the smart one', async () => {
  const old = await start({ files: FILES, open, settings: { pageWidth: 1000 } });
  // 115 letters is the nearest to it
  assert.equal(await pageWidth(old), '1014px');
  assert.equal((await blocks(old)).bigTable.step, null);
  await openSettings(old, 'font');
  assert.equal(await old.page.locator('.pref-seg button.on').innerText(), 'Classic');
  await old.key('Escape');
  await old.page.locator('#st-size').click();
  assert.equal(await shownLine(old).locator('.pref-slider-value').innerText(), '115 letters');

  const folder = mkdtempSync(join(tmpdir(), 'fedo-test-'));
  const profile = join(folder, 'profile');
  mkdirSync(profile);
  writeFileSync(join(profile, 'settings.json'), '{}');
  const fresh = await start({ files: { 'a.md': 'text\n' }, profile, folder });
  assert.equal(await pageWidth(fresh), '706px');
  assert.equal(await until(() => saved(fresh).smartWidth), true);
});

test('the settings switch between smart and classic, and each keeps the length of its own line', async () => {
  const fedo = await start({ files: FILES, open });
  await openSettings(fedo, 'font');
  const line = shownLine(fedo), hint = fedo.page.locator('.width-hint');
  assert.equal(await pageWidth(fedo), '860px');
  assert.match(await hint.innerText(), /as wide as text/);
  await line.locator('input').fill('200');
  assert.equal(await pageWidth(fedo), `${Math.round(17 * 34 * 200 / 75) + 128}px`);
  await fedo.page.locator('.pref-seg button', { hasText: 'Smart' }).click();
  assert.equal(await pageWidth(fedo), '706px');
  assert.match(await hint.innerText(), /wider than text/);
  assert.equal(await until(() => saved(fedo).smartWidth), true);
  await line.locator('input').fill('200');
  assert.equal(await pageWidth(fedo), `${Math.round(17 * 34 * 200 / 75) + 128}px`, 'a smart line gets as long as a classic one');
  await line.locator('input').fill('95');
  assert.equal(await pageWidth(fedo), '860px');
  assert.equal(await line.locator('.pref-slider-value').innerText(), '95 letters');
  await fedo.page.locator('.pref-seg button', { hasText: 'Classic' }).click();
  assert.equal(await line.locator('.pref-slider-value').innerText(), '200 letters');
  await until(async () => (await blocks(fedo)).bigTable.step === null);
  assert.equal((await blocks(fedo)).bigTable.step, null);
  assert.equal(await until(() => saved(fedo).smartWidth === false && saved(fedo).classicLetters === 200 && saved(fedo).lineLetters === 95), true);
  await fedo.page.locator('.pref-link', { hasText: 'Reset to default' }).click();
  assert.equal(await pageWidth(fedo), '706px');
  assert.deepEqual(fedo.errors, []);
});

test('the size panel has a slider for each, and the page follows it', async () => {
  const fedo = await start({ files: FILES, open, settings: { smartWidth: true } });
  await fedo.page.locator('#st-size').click();
  const line = shownLine(fedo);
  assert.equal(await line.locator('.pref-slider-value').innerText(), '75 letters');
  await line.locator('input').focus();
  await fedo.key('ArrowRight');
  assert.equal(await line.locator('.pref-slider-value').innerText(), '80 letters');
  assert.equal(await pageWidth(fedo), `${Math.round(17 * 34 * 80 / 75) + 128}px`);
  await line.locator('input').fill('55');
  // a picture is as wide as with any other line
  await resize(fedo, 1400);
  assert.equal(await until(async () => (await blocks(fedo)).widePicture.width === 867), true);
  assert.equal((await blocks(fedo)).text.width, 424);
  assert.equal(await until(() => saved(fedo).lineLetters === 55), true);
  await fedo.page.locator('.pref-seg button', { hasText: 'Classic' }).click();
  assert.equal(await line.locator('.pref-slider-value').innerText(), '95 letters');
  assert.equal(await pageWidth(fedo), '860px');
  // the page follows the text size
  await fedo.page.locator('.size-panel .pref-slider', { hasText: 'Text size' }).locator('input').fill('20');
  assert.equal(await pageWidth(fedo), `${Math.round(20 * 34 * 95 / 75) + 128}px`);
  assert.equal(await until(() => saved(fedo).fontSize === 20), true);
  assert.deepEqual(fedo.errors, []);
});

test('the size panel and the settings show the same values, and the settings bring the usual ones back (#248)', async () => {
  // someone who saved defaults of their own once, and has changed the size since then
  const before = { smartWidth: true, fontSize: 19, userDefaults: { fontSize: 24, lineHeight: 1.95, smartWidth: true, lineLetters: 75, classicLetters: 95 } };
  const fedo = await start({ files: FILES, open, settings: before });
  const textSize = (place) => fedo.page.locator(`${place} .pref-slider`, { hasText: 'Text size' });
  const width = (size) => `${Math.round(size * 34) + 128}px`;
  assert.equal(await pageWidth(fedo), width(19), 'the update changes nothing on the page');
  await fedo.page.locator('#st-size').click();
  assert.equal(await fedo.page.locator('.size-panel .btn, .size-panel .sp-foot').count(), 0);
  assert.equal(await textSize('.size-panel').locator('.pref-slider-value').innerText(), '19');
  await textSize('.size-panel').locator('input').fill('21');
  await fedo.key('Escape');
  await openSettings(fedo, 'font');
  assert.equal(await textSize('.pref-modal').locator('.pref-slider-value').innerText(), '21');
  await fedo.page.locator('.pref-link', { hasText: 'Reset to default' }).click();
  assert.equal(await textSize('.pref-modal').locator('.pref-slider-value').innerText(), '17');
  assert.equal(await pageWidth(fedo), width(17));
  await fedo.key('Escape');
  await fedo.page.locator('#st-zoom').click();
  assert.equal(await fedo.page.locator('.size-panel .sp-reset').innerText(), 'Reset to default');
  assert.deepEqual(fedo.errors, []);
});

test('the text being read stays in sight while a slider of the size panel changes the page', async () => {
  const long = Array.from({ length: 120 }, (_, i) => `## Part ${i}\n\n${'Some words in a paragraph. '.repeat(40)}`).join('\n\n');
  const fedo = await start({ files: { 'a.md': long }, open, settings: { smartWidth: true } });
  const atTop = () => fedo.page.evaluate(() => {
    const top = document.querySelector('.pane.active').getBoundingClientRect().top;
    return [...document.querySelectorAll('.ProseMirror h2')].find((heading) => heading.getBoundingClientRect().bottom > top + 1).textContent;
  });
  await fedo.page.evaluate(() => { document.querySelectorAll('.ProseMirror h2')[60].scrollIntoView(); });
  await wait(300);
  assert.equal(await atTop(), 'Part 60');
  await fedo.page.locator('#st-size').click();
  await shownLine(fedo).locator('input').fill('95');
  assert.equal(await until(() => pageWidth(fedo), (width) => width === '860px'), '860px');
  await wait(300);
  assert.equal(await atTop(), 'Part 60');
  assert.deepEqual(fedo.errors, []);
});

test('the link beside the hint shows both widths in pictures, and a picture chooses its width', async () => {
  const fedo = await start({ files: FILES, open, settings: { smartWidth: true } });
  const guide = fedo.page.locator('.width-guide'), chosen = guide.locator('[aria-checked="true"] .width-name');
  await openSettings(fedo, 'font');
  await fedo.page.locator('.width-link').click();
  assert.equal(await guide.locator('svg[viewBox="0 0 300 240"]').count(), 2);
  assert.equal(await chosen.innerText(), 'Smart');
  await guide.locator('.width-card', { hasText: 'Classic' }).click();
  assert.equal(await chosen.innerText(), 'Classic');
  assert.equal(await pageWidth(fedo), '860px');
  await fedo.key('Escape');
  assert.equal(await guide.count(), 0);
  assert.equal(await fedo.page.locator('.pref-seg button.on').innerText(), 'Classic', 'the settings are still open and show it');
  await fedo.key('Escape');

  await fedo.page.locator('#st-size').click();
  await fedo.page.locator('.width-link').click();
  await fedo.key('ArrowRight');
  assert.equal(await chosen.innerText(), 'Smart');
  await guide.locator('.pref-round').click();
  assert.equal(await fedo.page.locator('.size-panel .pref-seg button.on').innerText(), 'Smart', 'the panel is still open too');
  assert.equal(await shownLine(fedo).locator('.pref-slider-value').innerText(), '75 letters');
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
