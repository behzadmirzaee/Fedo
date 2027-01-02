// Dragging tabs, and their groups: the order, joining a group, side by side, a window of its own.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Fedo, SETTLE, until, wait, withFedo } from '../helpers/app.mjs';

const FILES = { 'a.md': 'first\n', 'b.md': 'second\n', 'c.md': 'third\n', 'd.md': 'fourth\n' };
const names = async (fedo) => (await fedo.tabs()).map((tab) => tab.name);
const tabOf = (fedo, name) => fedo.page.locator('.tab', { hasText: name });
const grouped = (fedo) => fedo.page.evaluate(() => [...document.querySelectorAll('.tab.grouped .t-title')].map((title) => title.textContent));
const chips = (fedo) => fedo.page.evaluate(() => [...document.querySelectorAll('.tgroup, .vgroup')].map((chip) => ({ text: chip.innerText.replace(/\s+/g, ' ').trim(), color: chip.style.getPropertyValue('--g') })));
const saysOrder = (list) => (now) => now.join() === list.join();
const checkOrder = async (fedo, list) => { assert.deepEqual(await until(() => names(fedo), saysOrder(list)), list); };

/** a point of an element: `part` 0 is its left or top edge, 1 the right or bottom one */
async function pointIn(locator, part = 0.5, partDown = 0.5) {
  const box = await locator.boundingBox();
  return { x: box.x + box.width * part, y: box.y + box.height * partDown };
}
/** presses a tab and moves it there, with the button still down */
async function drag(fedo, name, to, part = 0.3) {
  const from = await pointIn(tabOf(fedo, name), part);
  await fedo.page.mouse.move(from.x, from.y);
  await fedo.page.mouse.down();
  await fedo.page.mouse.move(from.x + 8, from.y, { steps: 2 });
  await fedo.page.mouse.move(to.x, to.y, { steps: 6 });
}
const drop = async (fedo) => { await fedo.page.mouse.up(); await wait(120); };
async function addToNewGroup(fedo, name, title = '') {
  await tabOf(fedo, name).click({ button: 'right' });
  await fedo.page.getByText('Add to new group').click();
  await wait(200);
  if (title) await fedo.type(title);
  await fedo.key('Escape');
}

test('a tab dropped elsewhere in the bar moves there, and the place is kept', withFedo({ files: FILES }, async (fedo) => {
  await drag(fedo, 'a.md', await pointIn(tabOf(fedo, 'c.md'), 0.8));
  assert.equal(await fedo.page.locator('.tab.drag-over').count(), 1);
  await drop(fedo);
  await checkOrder(fedo, ['b.md', 'c.md', 'a.md', 'd.md']);
  await drag(fedo, 'd.md', await pointIn(tabOf(fedo, 'b.md'), 0.2));
  await drop(fedo);
  await checkOrder(fedo, ['d.md', 'b.md', 'c.md', 'a.md']);
  assert.equal(await fedo.page.locator('.drag-over, .drag-over-after, .dragging, .g-join').count(), 0);
  assert.deepEqual(fedo.errors, []);
}));

test('a tab dropped on a tab of a group joins it, and one dropped outside leaves it', withFedo({ files: FILES }, async (fedo) => {
  await addToNewGroup(fedo, 'b.md', 'Work');
  await drag(fedo, 'd.md', await pointIn(tabOf(fedo, 'b.md'), 0.8));
  assert.ok(await fedo.page.locator('.tab.g-join', { hasText: 'b.md' }).count());
  await drop(fedo);
  await checkOrder(fedo, ['a.md', 'b.md', 'd.md', 'c.md']);
  assert.deepEqual(await grouped(fedo), ['b.md', 'd.md']);
  await drag(fedo, 'b.md', await pointIn(tabOf(fedo, 'a.md'), 0.2));
  await drop(fedo);
  await checkOrder(fedo, ['b.md', 'a.md', 'd.md', 'c.md']);
  assert.deepEqual(await grouped(fedo), ['d.md']);
  assert.deepEqual(fedo.errors, []);
}));

test('a folded group takes the tab dropped on its name, and opens with a click', withFedo({ files: FILES }, async (fedo) => {
  await addToNewGroup(fedo, 'b.md', 'Work');
  await fedo.open('a.md');
  await fedo.page.locator('.tgroup').click();
  await checkOrder(fedo, ['a.md', 'c.md', 'd.md']);
  assert.equal((await chips(fedo))[0].text, 'Work 1');
  await drag(fedo, 'd.md', await pointIn(fedo.page.locator('.tgroup')));
  await drop(fedo);
  await until(async () => (await chips(fedo))[0].text === 'Work 2');
  assert.equal((await chips(fedo))[0].text, 'Work 2');
  await fedo.page.locator('.tgroup').click();
  assert.deepEqual(await until(() => grouped(fedo), saysOrder(['b.md', 'd.md'])), ['b.md', 'd.md']);
  assert.deepEqual(fedo.errors, []);
}));

test('each new group has its own colour, and an ungrouped one is gone', withFedo({ files: FILES }, async (fedo) => {
  await addToNewGroup(fedo, 'a.md', 'One');
  await addToNewGroup(fedo, 'c.md', 'Two');
  const [one, two] = await chips(fedo);
  assert.deepEqual([one.text, two.text], ['One', 'Two']);
  assert.notEqual(one.color, two.color);
  await fedo.page.locator('.tgroup', { hasText: 'One' }).click({ button: 'right' });
  await fedo.page.getByText('Ungroup').click();
  await until(async () => (await chips(fedo)).length === 1);
  assert.deepEqual((await chips(fedo)).map((chip) => chip.text), ['Two']);
  assert.deepEqual(await grouped(fedo), ['c.md']);
  assert.deepEqual(fedo.errors, []);
}));

test('selected tabs move together, and a plain click ends the selection', withFedo({ files: FILES }, async (fedo) => {
  await tabOf(fedo, 'a.md').click();
  await tabOf(fedo, 'c.md').click({ modifiers: ['ControlOrMeta'] });
  assert.equal(await fedo.page.locator('.tab.ms').count(), 2);
  await drag(fedo, 'c.md', await pointIn(tabOf(fedo, 'd.md'), 0.8));
  await drop(fedo);
  await checkOrder(fedo, ['b.md', 'd.md', 'a.md', 'c.md']);
  assert.equal(await fedo.page.locator('.tab.ms').count(), 2);
  await tabOf(fedo, 'a.md').click();
  assert.equal(await until(() => fedo.page.locator('.tab.ms').count(), (count) => count === 0), 0);
  assert.deepEqual(fedo.errors, []);
}));

test('a tab dropped on the page opens beside the document that was there', withFedo({ files: FILES }, async (fedo) => {
  await fedo.open('a.md');
  await drag(fedo, 'c.md', await pointIn(fedo.page.locator('#sheet'), 0.25));
  assert.equal(await fedo.page.locator('#split-drop').count(), 1);
  await drop(fedo);
  assert.ok(await until(() => fedo.page.evaluate(() => document.body.classList.contains('split-on'))));
  assert.equal(await fedo.page.locator('#split-drop').count(), 0);
  assert.deepEqual(await fedo.page.evaluate(() => [...document.querySelectorAll('.tab-pair .t-title')].map((title) => title.textContent).sort()), ['a.md', 'c.md']);
  assert.deepEqual(fedo.errors, []);
}));

test('a tab dragged out of the bar gets a window of its own, with its unsaved text', withFedo({ files: FILES }, async (fedo) => {
  await fedo.open('b.md');
  await fedo.caretInFirst();
  await fedo.type(' more');
  await wait(SETTLE);
  const opens = fedo.app.waitForEvent('window');
  await drag(fedo, 'b.md', await pointIn(fedo.page.locator('#sheet')));
  const other = await opens;
  await drop(fedo);
  await other.waitForFunction(() => window.__nvReady, null, { timeout: 20000 });
  await checkOrder(fedo, ['a.md', 'c.md', 'd.md']);
  assert.equal(await until(() => other.evaluate(() => document.querySelector('.pane.active .ProseMirror')?.innerText.trim()), (text) => text === 'second more'), 'second more');
  assert.equal(fedo.read('b.md'), 'second\n');
  // the drag is over in both windows
  await drag(fedo, 'a.md', await pointIn(tabOf(fedo, 'c.md'), 0.8));
  await drop(fedo);
  await checkOrder(fedo, ['c.md', 'a.md', 'd.md']);
  assert.deepEqual(fedo.errors, []);
}));

test('a tab of another window shows where it would land, and lands there', withFedo({ files: FILES }, async (fedo) => {
  const send = (channel, ...args) => fedo.app.evaluate(({ BrowserWindow }, [name, values]) => { BrowserWindow.getAllWindows()[0].webContents.send(name, ...values); }, [channel, args]);
  const at = await pointIn(tabOf(fedo, 'c.md'), 0.2);
  await send('tab-drag-hover', { ...at, names: ['guest.md', 'x.md'] });
  assert.ok(await until(() => fedo.page.locator('.drop-ghost').count()));
  assert.deepEqual(await names(fedo), ['a.md', 'b.md', 'guest.md +1', 'c.md', 'd.md']);
  await send('tab-drag-hover', { x: at.x, y: 400, names: ['guest.md'] });
  assert.equal(await until(() => fedo.page.locator('.drop-ghost').count(), (count) => count === 0), 0);
  await send('tab-drag-hover', { ...at, names: ['guest.md'] });
  await until(() => fedo.page.locator('.drop-ghost').count());
  await send('tab-drag-done');
  assert.equal(await until(() => fedo.page.locator('.drop-ghost').count(), (count) => count === 0), 0);
  await send('receive-tab', [{ path: null, title: 'guest', content: 'hello', dirty: true, group: { name: 'Work', color: 'red' } }], at);
  await checkOrder(fedo, ['a.md', 'b.md', 'guest', 'c.md', 'd.md']);
  assert.deepEqual(await grouped(fedo), ['guest']);
  assert.equal((await chips(fedo))[0].text, 'Work');
  assert.deepEqual(fedo.errors, []);
}));

test('tabs in the side column are dragged up and down', withFedo({ files: FILES, settings: { verticalTabs: true } }, async (fedo) => {
  await drag(fedo, 'a.md', await pointIn(tabOf(fedo, 'c.md'), 0.3, 0.8));
  await drop(fedo);
  await checkOrder(fedo, ['b.md', 'c.md', 'a.md', 'd.md']);
  await addToNewGroup(fedo, 'b.md', 'Work');
  assert.equal((await chips(fedo))[0].text, 'Work 1');
  assert.deepEqual(fedo.errors, []);
}));

// ---------- beside a group, and whole groups ----------
const BARS = [['the bar', {}], ['the side column', { verticalTabs: true }]];
/** a point of an element along the bar: 0 is where the element starts, 1 where it ends */
const along = (fedo, locator, part) => fedo.page.evaluate(() => document.body.classList.contains('vtabs-on') || !!document.querySelector('#vtabs-list .tab'))
  .then((vertical) => (vertical ? pointIn(locator, 0.3, part) : pointIn(locator, part, 0.5)));
const chipOf = (fedo, name) => fedo.page.locator(':is(.tgroup, .vgroup)', { hasText: name });
/** the line that shows the place: what it is drawn on, and on which end of it */
const mark = (fedo) => fedo.page.evaluate(() => {
  const nodes = [...document.querySelectorAll('.drag-over, .drag-over-after, .drop-before, .drop-after')];
  return nodes.map((node) => `${node.matches('.drag-over, .drop-before') ? 'before' : 'after'} ${node.querySelector('.t-title, .g-name').textContent}`).join();
});
/** group names and tabs as they stand in the bar */
const bar = (fedo) => fedo.page.evaluate(() => [...document.querySelectorAll(':is(#tabs, #vtabs-list) :is(.tab, .tgroup, .vgroup)')]
  .map((node) => (node.matches('.tab') ? node.querySelector('.t-title').textContent.replace('.md', '') + (node.matches('.grouped') ? '*' : '') : node.querySelector('.g-name').textContent)).join(' '));
const checkBar = async (fedo, wanted) => { assert.equal(await until(() => bar(fedo), (now) => now === wanted, 2000), wanted); };
async function dragTo(fedo, source, to, line) {
  const from = await pointIn(source, 0.3);
  await fedo.page.mouse.move(from.x, from.y);
  await fedo.page.mouse.down();
  await fedo.page.mouse.move(from.x + 8, from.y, { steps: 2 });
  await fedo.page.mouse.move(to.x, to.y, { steps: 6 });
  assert.equal(await mark(fedo), line);
  await drop(fedo);
}
/** a little past the last thing in the bar */
async function pastEnd(fedo, locator) {
  const end = await along(fedo, locator, 1);
  return (await fedo.page.locator('#vtabs-list .tab').count()) ? { x: end.x, y: end.y + 12 } : { x: end.x + 8, y: end.y };
}

for (const [where, settings] of BARS) {
  test(`above a group: the line is on its name, and the tab lands outside it, in ${where} (#251)`, withFedo({ files: FILES, settings }, async (fedo) => {
    await addToNewGroup(fedo, 'c.md', 'Work');
    await checkBar(fedo, 'a b Work c* d');
    await dragTo(fedo, tabOf(fedo, 'd.md'), await along(fedo, tabOf(fedo, 'b.md'), 0.8), 'before Work');
    await checkBar(fedo, 'a b d Work c*');
    await chipOf(fedo, 'Work').click();
    await checkBar(fedo, 'a b d Work');
    await dragTo(fedo, tabOf(fedo, 'a.md'), await along(fedo, tabOf(fedo, 'd.md'), 0.8), 'before Work');
    await checkBar(fedo, 'b d a Work');
    assert.deepEqual(fedo.errors, []);
  }));

  test(`above a folded group in the middle, in ${where} (#251)`, withFedo({ files: FILES, settings }, async (fedo) => {
    await addToNewGroup(fedo, 'c.md', 'Work');
    await tabOf(fedo, 'a.md').click();
    await chipOf(fedo, 'Work').click();
    await checkBar(fedo, 'a b Work d');
    await dragTo(fedo, tabOf(fedo, 'a.md'), await along(fedo, tabOf(fedo, 'b.md'), 0.8), 'before Work');
    await checkBar(fedo, 'b a Work d');
    await dragTo(fedo, tabOf(fedo, 'b.md'), await along(fedo, tabOf(fedo, 'd.md'), 0.2), 'before d.md');
    await checkBar(fedo, 'a Work b d');
    assert.deepEqual(fedo.errors, []);
  }));

  test(`below the last group, folded or open, a tab lands outside it, in ${where} (#251)`, withFedo({ files: FILES, settings }, async (fedo) => {
    await addToNewGroup(fedo, 'd.md', 'Work');
    await dragTo(fedo, tabOf(fedo, 'a.md'), await pastEnd(fedo, tabOf(fedo, 'd.md')), 'after d.md');
    await checkBar(fedo, 'b c Work d* a');
    await dragTo(fedo, tabOf(fedo, 'a.md'), await along(fedo, tabOf(fedo, 'b.md'), 0.2), 'before b.md');
    await tabOf(fedo, 'b.md').click();
    await chipOf(fedo, 'Work').click();
    await checkBar(fedo, 'a b c Work');
    await dragTo(fedo, tabOf(fedo, 'b.md'), await pastEnd(fedo, chipOf(fedo, 'Work')), 'after Work');
    await checkBar(fedo, 'a c Work b');
    // the last tab of a group still takes the one dropped on it
    await chipOf(fedo, 'Work').click();
    await dragTo(fedo, tabOf(fedo, 'a.md'), await along(fedo, tabOf(fedo, 'd.md'), 0.8), 'after d.md');
    await checkBar(fedo, 'c Work d* a* b');
    assert.deepEqual(fedo.errors, []);
  }));

  test(`a group is dragged by its name, open or folded, and never into another one, in ${where} (#252)`, async () => {
    const files = { ...FILES, 'e.md': 'fifth\n' };
    const fedo = await Fedo.start({ files, settings: { ...settings, restoreSession: true } });
    let again;
    try {
      await addToNewGroup(fedo, 'b.md', 'Work');
      await dragTo(fedo, tabOf(fedo, 'c.md'), await along(fedo, tabOf(fedo, 'b.md'), 0.8), 'after b.md');
      await addToNewGroup(fedo, 'e.md', 'Home');
      await checkBar(fedo, 'a Work b* c* d Home e*');
      await dragTo(fedo, chipOf(fedo, 'Work'), await along(fedo, tabOf(fedo, 'a.md'), 0.2), 'before a.md');
      await checkBar(fedo, 'Work b* c* a d Home e*');
      // over the tab of another group it lands before or after that whole group
      await dragTo(fedo, chipOf(fedo, 'Work'), await along(fedo, chipOf(fedo, 'Home'), 0.2), 'before Home');
      await checkBar(fedo, 'a d Work b* c* Home e*');
      await dragTo(fedo, chipOf(fedo, 'Work'), await along(fedo, tabOf(fedo, 'e.md'), 0.8), 'after e.md');
      await checkBar(fedo, 'a d Home e* Work b* c*');
      await tabOf(fedo, 'a.md').click();
      await chipOf(fedo, 'Work').click();
      await checkBar(fedo, 'a d Home e* Work');
      await dragTo(fedo, chipOf(fedo, 'Work'), await along(fedo, tabOf(fedo, 'd.md'), 0.2), 'before d.md');
      await checkBar(fedo, 'a Work d Home e*');
      // let go on itself, and on the page: nothing moves, folds or opens
      await dragTo(fedo, chipOf(fedo, 'Work'), await along(fedo, chipOf(fedo, 'Work'), 0.9), 'before d.md');
      await checkBar(fedo, 'a Work d Home e*');
      await dragTo(fedo, chipOf(fedo, 'Home'), await pointIn(fedo.page.locator('#sheet')), '');
      await checkBar(fedo, 'a Work d Home e*');
      assert.equal(await fedo.page.locator('.dragging').count(), 0);
      await chipOf(fedo, 'Work').click();
      await checkBar(fedo, 'a Work b* c* d Home e*');
      await wait(800);
      await fedo.closeWindow();
      again = await Fedo.start({ folder: fedo.dir, profile: fedo.profile });
      await checkBar(again, 'a Work b* c* d Home e*');
      assert.deepEqual(again.errors, []);
    } finally { await (again ?? fedo).quit(); }
  });
}

test('a tab of another window lands beside a group, where it is shown (#251)', withFedo({ files: FILES }, async (fedo) => {
  const send = (channel, ...args) => fedo.app.evaluate(({ BrowserWindow }, [name, values]) => { BrowserWindow.getAllWindows()[0].webContents.send(name, ...values); }, [channel, args]);
  await addToNewGroup(fedo, 'd.md', 'Work');
  await tabOf(fedo, 'a.md').click();
  await chipOf(fedo, 'Work').click();
  const guest = [{ path: null, title: 'guest', content: 'hello', dirty: true }];
  const above = await pointIn(tabOf(fedo, 'c.md'), 0.8);
  await send('tab-drag-hover', { ...above, names: ['guest'] });
  await until(() => fedo.page.locator('.drop-ghost').count());
  assert.equal(await bar(fedo), 'a b c guest Work');
  await send('receive-tab', guest, above);
  await checkBar(fedo, 'a b c guest Work');
  const below = await pastEnd(fedo, chipOf(fedo, 'Work'));
  await send('tab-drag-hover', { ...below, names: ['last'] });
  await until(() => fedo.page.locator('.drop-ghost').count());
  assert.equal(await bar(fedo), 'a b c guest Work last');
  await send('receive-tab', [{ ...guest[0], title: 'last' }], below);
  await checkBar(fedo, 'a b c guest Work last');
  assert.deepEqual(fedo.errors, []);
}));

test('the line is on the side where the tab lands, in both languages (#251)', async () => {
  for (const [uiLang, edge] of [['en', 'inset 3px'], ['fa', 'inset -3px']]) {
    const fedo = await Fedo.start({ files: FILES, settings: { uiLang } });
    try {
      await drag(fedo, 'd.md', await pointIn(tabOf(fedo, 'b.md'), uiLang === 'fa' ? 0.8 : 0.2), 0.5);
      const shadow = await fedo.page.evaluate(() => getComputedStyle(document.querySelector('.tab.drag-over')).boxShadow);
      assert.ok(shadow.endsWith(edge.replace('inset ', '') + ' 0px 0px 0px inset'), shadow);
      await drop(fedo);
      await checkOrder(fedo, ['a.md', 'd.md', 'b.md', 'c.md']);
    } finally { await fedo.quit(); }
  }
});
