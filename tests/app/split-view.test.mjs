// Two documents side by side: opening the pair, its two sides, the line between them and scrolling together.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SETTLE, until, wait, withFedo } from '../helpers/app.mjs';

const FILES = { 'a.md': 'first one\n', 'b.md': 'second\n', 'c.md': 'third\n' };
const long = (name) => Array.from({ length: 12 }, (_, i) => `## Part ${i}\n\n${`${name} text. `.repeat(name === 'b' ? 300 : 120)}\n`).join('\n');

const isSplit = (fedo) => fedo.page.evaluate(() => document.body.classList.contains('split-on'));
const checkSplit = async (fedo, on = true) => { assert.equal(await until(() => isSplit(fedo), (now) => now === on), on); };
const front = async (fedo) => (await fedo.tabs()).find((tab) => tab.active)?.name;
/** the names above the two sheets */
const sides = (fedo) => fedo.page.evaluate(() => Object.fromEntries([...document.querySelectorAll('.split-head:not([hidden])')].map((head) => [head.dataset.side, head.querySelector('.sh-t').textContent])));
const checkSides = async (fedo, a, b) => { assert.deepEqual(await until(() => sides(fedo), (now) => now.a === a && now.b === b), { a, b }); };
const box = (fedo, selector) => fedo.page.locator(selector).boundingBox();
const head = (fedo, side) => fedo.page.locator(`.split-head[data-side="${side}"]`);
/** `a.md` and `b.md` side by side, `b.md` in front */
async function openPair(fedo) {
  await fedo.open('a.md');
  await fedo.page.locator('.tab', { hasText: 'b.md' }).click({ button: 'right' });
  await fedo.page.getByText('Open beside current').click();
  await checkSplit(fedo);
  await checkSides(fedo, 'a.md', 'b.md');
}
async function sideMenu(fedo, side, label) {
  await head(fedo, side).locator('[aria-haspopup="menu"]').last().click();
  await fedo.page.locator('.menu').getByText(label, { exact: true }).click();
}

test('the second side asks for a document, and Escape takes it back', withFedo({ files: FILES }, async (fedo) => {
  await fedo.open('a.md');
  await fedo.page.locator('#btn-split').click();
  await checkSplit(fedo);
  assert.deepEqual(await fedo.page.locator('#split-pick .sp-list button').allInnerTexts(), ['b.md', 'c.md']);
  await fedo.key('Escape');
  await checkSplit(fedo, false);
  await fedo.key('Control+\\');
  await checkSplit(fedo);
  await fedo.page.locator('#split-pick .sp-list button', { hasText: 'c.md' }).click();
  await checkSides(fedo, 'a.md', 'c.md');
  assert.equal(await front(fedo), 'c.md');
  assert.equal(await fedo.page.locator('#btn-split').getAttribute('aria-pressed'), 'true');
  await fedo.key('Control+\\');
  await checkSplit(fedo, false);
  assert.equal(await front(fedo), 'c.md');
  assert.equal((await fedo.tabs()).length, 3);
  assert.deepEqual(fedo.errors, []);
}));

test('a new document can be the second side', withFedo({ files: FILES }, async (fedo) => {
  await fedo.open('a.md');
  await fedo.key('Control+\\');
  await fedo.page.locator('#split-pick .sp-acts button').first().click();
  await until(async () => (await fedo.tabs()).length === 4);
  await checkSplit(fedo);
  await until(async () => (await sides(fedo)).b);
  await fedo.page.locator('#sheet2 .ProseMirror').click();
  await fedo.type('typed there');
  await wait(SETTLE);
  assert.equal(await fedo.text(), 'typed there');
  assert.equal((await sides(fedo)).a, 'a.md');
  assert.deepEqual(fedo.errors, []);
}));

test('working in one side makes it the active one, and the other keeps a small status bar', withFedo({ files: FILES }, async (fedo) => {
  await openPair(fedo);
  const mini = (side) => fedo.page.locator(`.st-mini[data-side="${side}"]`);
  assert.equal(await front(fedo), 'b.md');
  assert.match(await mini('a').innerText(), /2/);
  assert.equal(await mini('b').isVisible(), false);
  assert.equal(await fedo.page.locator('#sheet2 #statusbar').count(), 1);
  await fedo.page.locator('#sheet .pane.shown .ProseMirror').click();
  assert.equal(await until(() => front(fedo), (name) => name === 'a.md'), 'a.md');
  assert.equal(await mini('b').isVisible(), true);
  assert.equal(await fedo.page.locator('#sheet #statusbar').count(), 1);
  await fedo.key('Control+Alt+ArrowLeft');
  assert.equal(await until(() => front(fedo), (name) => name === 'b.md'), 'b.md');
  await fedo.key('Control+Alt+ArrowRight');
  assert.equal(await until(() => front(fedo), (name) => name === 'a.md'), 'a.md');
  // a document outside the pair fills the window; the pair comes back with either of its own
  await fedo.open('c.md');
  await checkSplit(fedo, false);
  await fedo.open('a.md');
  await checkSplit(fedo);
  assert.deepEqual(fedo.errors, []);
}));

test('the menu of a side swaps, stacks and separates the two', withFedo({ files: FILES }, async (fedo) => {
  await openPair(fedo);
  await sideMenu(fedo, 'a', 'Swap left and right');
  await checkSides(fedo, 'b.md', 'a.md');
  await sideMenu(fedo, 'a', 'Top and bottom');
  await until(() => fedo.page.evaluate(() => document.body.classList.contains('split-vert')));
  const [one, two] = [await box(fedo, '#sheet'), await box(fedo, '#sheet2')];
  assert.ok(Math.abs(one.x - two.x) < 2 && Math.abs(one.y - two.y) > 100, JSON.stringify([one, two]));
  await sideMenu(fedo, 'a', 'Side by side');
  assert.equal(await until(() => fedo.page.evaluate(() => document.body.classList.contains('split-vert')), (on) => !on), false);
  await sideMenu(fedo, 'b', 'Separate tabs');
  await checkSplit(fedo, false);
  assert.equal(await front(fedo), 'a.md');
  assert.equal(await fedo.page.locator('.tab-pair').count(), 0);
  assert.deepEqual(fedo.errors, []);
}));

test('a closed side stays open as a tab, and Undo brings the pair back', withFedo({ files: FILES }, async (fedo) => {
  await openPair(fedo);
  await head(fedo, 'b').locator('[title="Close this side"]').click();
  await checkSplit(fedo, false);
  assert.equal(await front(fedo), 'a.md');
  assert.equal((await fedo.tabs()).length, 3);
  await fedo.page.locator('.toast button', { hasText: 'Undo' }).click();
  await checkSplit(fedo);
  await checkSides(fedo, 'a.md', 'b.md');
  assert.deepEqual(fedo.errors, []);
}));

test('the name of a side changes its document, or swaps the two', withFedo({ files: FILES }, async (fedo) => {
  await openPair(fedo);
  const choose = async (side, name) => {
    await head(fedo, side).locator('.sh-name').click();
    await fedo.page.locator('.ds-list .mi', { hasText: name }).click();
  };
  await choose('a', 'c.md');
  await checkSides(fedo, 'c.md', 'b.md');
  assert.equal(await front(fedo), 'c.md');
  await choose('a', 'b.md');
  await checkSides(fedo, 'b.md', 'c.md');
  assert.deepEqual(fedo.errors, []);
}));

test('the line between the two is dragged within limits, and a double click halves it', withFedo({ files: FILES }, async (fedo) => {
  await openPair(fedo);
  const share = async () => { const [a, b] = [await box(fedo, '#sheet'), await box(fedo, '#sheet2')]; return a.width / (a.width + b.width); };
  const dragLine = async (dx) => {
    const line = await box(fedo, '#split-dv');
    const [x, y] = [line.x + line.width / 2, line.y + 60];
    await fedo.page.mouse.move(x, y);
    await fedo.page.mouse.down();
    await fedo.page.mouse.move(x + dx, y, { steps: 4 });
    await fedo.page.mouse.up();
    await wait(100);
  };
  assert.ok(Math.abs(await share() - 0.5) < 0.02, String(await share()));
  await dragLine(60);
  const moved = await share();
  assert.ok(Math.abs(moved - 0.5) > 0.03, String(moved));
  await dragLine(-3000);
  await dragLine(3000);
  const [a, b] = [await box(fedo, '#sheet'), await box(fedo, '#sheet2')];
  assert.ok(Math.min(a.width, b.width) > 340, `${a.width} ${b.width}`);
  await fedo.page.locator('#split-dv').dblclick({ position: { x: 4, y: 60 } });
  await wait(100);
  assert.ok(Math.abs(await share() - 0.5) < 0.02, String(await share()));
  assert.deepEqual(fedo.errors, []);
}));

test('with synced scrolling the other side follows, heading by heading', withFedo({ files: { 'a.md': long('a'), 'b.md': long('b') } }, async (fedo) => {
  await openPair(fedo);
  const scrollTo = (sheet, y) => fedo.page.evaluate(([where, top]) => { document.querySelector(`${where} .pane.shown`).scrollTop = top; }, [sheet, y]);
  const top = (sheet) => fedo.page.evaluate((where) => document.querySelector(`${where} .pane.shown`).scrollTop, sheet);
  await scrollTo('#sheet', 500);
  await wait(200);
  assert.equal(await top('#sheet2'), 0);
  await scrollTo('#sheet', 0);
  await fedo.page.locator('#split-sync').click();
  assert.equal(await fedo.page.locator('#split-sync').getAttribute('aria-pressed'), 'true');
  const heading = (sheet, text) => fedo.page.evaluate(([where, name]) => {
    const pane = document.querySelector(`${where} .pane.shown`);
    return [...pane.querySelectorAll('h2')].find((h) => h.innerText.trim() === name).getBoundingClientRect().top - pane.getBoundingClientRect().top;
  }, [sheet, text]);
  await scrollTo('#sheet', await heading('#sheet', 'Part 5') - 24);
  assert.ok(await until(async () => Math.abs(await heading('#sheet2', 'Part 5') - 24) < 6), String(await heading('#sheet2', 'Part 5')));
  assert.deepEqual(fedo.errors, []);
}));

test('two selected tabs open side by side, and closing one ends the pair', withFedo({ files: FILES }, async (fedo) => {
  await fedo.page.locator('.tab', { hasText: 'a.md' }).click();
  await fedo.page.locator('.tab', { hasText: 'c.md' }).click({ modifiers: ['ControlOrMeta'] });
  await fedo.page.locator('.tab', { hasText: 'c.md' }).click({ button: 'right' });
  await fedo.page.getByText('Open side by side').click();
  await checkSides(fedo, 'a.md', 'c.md');
  assert.deepEqual((await fedo.tabs()).map((tab) => tab.name), ['a.md', 'c.md', 'b.md']);
  await fedo.key('Control+w');
  await checkSplit(fedo, false);
  assert.deepEqual((await fedo.tabs()).map((tab) => tab.name), ['a.md', 'b.md']);
  assert.deepEqual(fedo.errors, []);
}));

test('a window that is too narrow says so, and shows one document until there is room', withFedo({ files: FILES }, async (fedo) => {
  const width = (px) => fedo.app.evaluate(({ BrowserWindow }, w) => { const win = BrowserWindow.getAllWindows()[0]; win.setSize(w, win.getSize()[1]); }, px);
  await openPair(fedo);
  const [wide] = await fedo.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getSize());
  await width(600);
  await checkSplit(fedo, false);
  await fedo.open('c.md');
  await fedo.key('Control+\\');
  assert.ok(await until(async () => (await fedo.toasts()).some((text) => text.includes('too narrow'))));
  await fedo.open('b.md');
  await width(wide);
  await checkSplit(fedo);
  await checkSides(fedo, 'a.md', 'b.md');
  assert.deepEqual(fedo.errors, []);
}));
