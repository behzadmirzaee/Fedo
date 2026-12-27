// A window that closes gives the caret back, so typing goes on without a click (#178).
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { Fedo, SETTLE, until, wait, withFedo } from '../helpers/app.mjs';
import { picture } from '../helpers/picture.mjs';

let fedo;
before(async () => { fedo = await Fedo.start({ files: { 'anchor.md': 'anchor\n', 'tool.bat': 'echo\n' }, open: ['anchor.md'] }); });
after(() => fedo.quit());

let n = 0;
const nextName = () => `focus-${++n}`;
/** a document with the caret after its first word */
async function doc(text = 'one two\n') {
  const name = `${nextName()}.md`;
  fedo.write(name, text);
  await fedo.open(name);
  await fedo.caretInFirst();
  for (let i = 0; i < 4; i++) await fedo.key('ArrowLeft');
  await wait(150);
}
const SAVE = '.save-modal', SETTINGS = '.pref-modal', MENU = '.menu', QUESTION = '.dialog';
const opened = async (selector, at = fedo) => { await at.page.locator(selector).last().waitFor({ timeout: 4000 }); await wait(150); };
const closed = async (selector, at = fedo) => { await until(async () => !(await at.page.locator(selector).count())); await wait(150); };
const outside = () => fedo.page.mouse.click(6, 400);
const fromMenu = async (label) => {
  await fedo.page.click('#btn-menu');
  await fedo.page.locator('.menu .mi, .menu button', { hasText: label }).first().click({ timeout: 4000 });
};
const text = (at = fedo) => at.page.evaluate(() => [...document.querySelectorAll('.pane.active .ProseMirror > p')].map((p) => p.innerText.trim()).join('/'));
/** types without a click, the way a person goes on writing */
const goOn = async (at = fedo) => { await at.page.keyboard.type('Z'); await wait(SETTLE); return text(at); };

const NEW_FILE = {
  'Enter': () => fedo.key('Enter'),
  'the button': () => fedo.page.locator(`${SAVE} .btn.primary`).click(),
  'Escape': () => fedo.key('Escape'),
  'a click outside': outside,
};
for (const [how, close] of Object.entries(NEW_FILE)) {
  test(`typing goes on after the first save is closed with ${how} (#178)`, async () => {
    await fedo.key('Control+t');
    await wait(SETTLE);
    await fedo.type('one two');
    for (let i = 0; i < 4; i++) await fedo.key('ArrowLeft');
    await fedo.key('Control+s');
    await opened(SAVE);
    await fedo.page.locator('#sv-name').fill(nextName());
    await close();
    await closed(SAVE);
    assert.equal(await goOn(), 'oneZ two');
    await fedo.key('Control+z');
  });
}

const run = async () => { await fedo.page.locator('.pane.active .ProseMirror a').first().click({ modifiers: ['ControlOrMeta'] }); };
const WINDOWS = {
  'save as, Escape': [SAVE, () => fedo.key('Control+Shift+s'), () => fedo.key('Escape')],
  'save as from the menu, Escape': [SAVE, () => fromMenu(/Save as/), () => fedo.key('Escape')],
  'settings, Escape': [SETTINGS, () => fedo.key('Control+,'), () => fedo.key('Escape')],
  'settings, a click outside': [SETTINGS, () => fedo.key('Control+,'), outside],
  'settings from the menu, Escape': [SETTINGS, () => fromMenu(/^\W*Settings/), () => fedo.key('Escape')],
  'the main menu, Escape': [MENU, () => fedo.page.click('#btn-menu'), () => fedo.key('Escape')],
};
for (const [what, [selector, open, close]] of Object.entries(WINDOWS)) {
  test(`typing goes on after ${what} (#178)`, async () => {
    await doc();
    await open();
    await opened(selector);
    await close();
    await closed(selector);
    assert.equal(await goOn(), 'oneZ two');
  });
}
for (const [how, close] of [['Escape', () => fedo.key('Escape')], ['a click outside', outside]]) {
  test(`typing goes on after a question is closed with ${how} (#178)`, async () => {
    await doc('one two\n\n[run](tool.bat)\n');
    await run();
    await opened(QUESTION);
    await close();
    await closed(QUESTION);
    assert.match(await goOn(), /Z/);
  });
}

test('a selected word is still selected after the window (#178)', async () => {
  await doc();
  await fedo.key('End');
  await fedo.key('Control+Shift+ArrowLeft');
  await fedo.key('Control+Shift+s');
  await opened(SAVE);
  await fedo.key('Escape');
  await closed(SAVE);
  assert.equal(await goOn(), 'one Z');
});
test('the caret goes back into a code block (#178)', async () => {
  await doc('text\n\n```js\nlet a = 1;\n```\n');
  await fedo.page.locator('.pane.active .cm-content').first().click();
  await fedo.key('End');
  await fedo.key('Control+Shift+s');
  await opened(SAVE);
  await fedo.key('Escape');
  await closed(SAVE);
  await goOn();
  assert.match(await fedo.page.locator('.pane.active .cm-content').first().innerText(), /let a = 1;Z/);
});
test('the caret goes back into the source (#178)', async () => {
  await doc();
  await fedo.key('Control+/');
  await wait(SETTLE);
  await fedo.key('Control+Home');
  for (let i = 0; i < 3; i++) await fedo.key('ArrowRight');
  await fedo.key('Control+Shift+s');
  await opened(SAVE);
  await fedo.key('Escape');
  await closed(SAVE);
  await goOn();
  assert.match(await fedo.page.locator('.pane.active .cm-content').first().innerText(), /oneZ two/);
  await fedo.key('Control+/');
});
test('closing the message after a save leaves the caret in the text (#178)', async () => {
  await doc();
  await fedo.key('Control+Shift+s');
  await opened(SAVE);
  await fedo.page.locator('#sv-name').fill(nextName());
  await fedo.key('Enter');
  await opened('.save-card');
  await fedo.page.locator('.save-card .msg-x').click();
  assert.equal(await goOn(), 'oneZ two');
});

test('a question over the save window goes back to that window (#178)', async () => {
  await doc();
  await fedo.key('Control+Shift+s');
  await opened(SAVE);
  await fedo.page.locator('#sv-name').fill('anchor');
  await fedo.key('Enter');
  await opened(QUESTION);
  await fedo.key('Escape');
  await closed(QUESTION);
  assert.equal(await goOn(), 'one two');
  await fedo.key('Escape');
  await closed(SAVE);
  assert.equal(await goOn(), 'oneZ two');
});
test('a menu item that opens a field keeps the caret in it (#178)', async () => {
  await doc();
  await fedo.page.locator('.tab.active').first().click({ button: 'right' });
  await opened(MENU);
  await fedo.page.locator('.menu .mi', { hasText: /Rename/ }).first().click();
  await wait(SETTLE);
  assert.equal(await goOn(), 'one two');
  await fedo.key('Escape');
});
test('a button reached with the keyboard keeps the focus (#178)', async () => {
  await doc();
  await fedo.page.evaluate(() => { document.activeElement.blur(); });
  await until(async () => { await fedo.key('Tab'); return fedo.page.evaluate(() => document.activeElement.id === 'btn-menu'); }, Boolean, 20_000);
  await fedo.key('Enter');
  await opened(MENU);
  await fedo.key('Escape');
  await closed(MENU);
  assert.equal(await fedo.page.evaluate(() => document.activeElement.id), 'btn-menu');
});
test('the page stays where it was scrolled to (#178)', async () => {
  await doc(`one two\n\n${'a line of text\n\n'.repeat(120)}`);
  const pane = fedo.page.locator('.pane.active');
  await pane.evaluate((node) => { node.scrollTop = 1500; });
  await wait(SETTLE);
  const before = await pane.evaluate((node) => node.scrollTop);
  await fedo.key('Control+Shift+s');
  await opened(SAVE);
  await fedo.key('Escape');
  await closed(SAVE);
  await wait(SETTLE);
  assert.equal(await pane.evaluate((node) => node.scrollTop), before);
  assert.ok(before > 1000, `${before}`);
});
test('a locked document stays locked (#178)', async () => {
  await doc();
  await fedo.key('F8');
  await wait(SETTLE);
  await fedo.key('Control+Shift+s');
  await opened(SAVE);
  await fedo.key('Escape');
  await closed(SAVE);
  assert.equal(await goOn(), 'one two');
  await fedo.key('F8');
});

test('the question in the picture editor does not send the keys to the document behind it (#178)', withFedo({ files: { 'a.md': 'one two\n\n![](p.png)\n', 'p.png': picture() }, open: ['a.md'] }, async (one) => {
  await one.caretInFirst();
  await one.page.locator('.pane.active .ProseMirror img:visible').first().dblclick();
  await opened('.ie-cv', one);
  const box = await one.page.locator('.ie-cv').boundingBox();
  await one.page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.3);
  await one.page.mouse.down();
  await one.page.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.6, { steps: 6 });
  await one.page.mouse.up();
  await one.key('Escape');
  if (!(await one.page.locator(QUESTION).count())) await one.key('Escape');
  await opened(QUESTION, one);
  await one.key('Escape');
  await closed(QUESTION, one);
  assert.equal(await one.page.locator('.ie-root').count(), 1);
  assert.match(await goOn(one), /^one two/);
  assert.equal(await one.page.evaluate(() => document.querySelector('.pane.active .ProseMirror').contains(document.activeElement)), false);
}));
test('in a split view the caret goes back to its own side (#178)', withFedo({ files: { 'a.md': 'one two\n', 'b.md': 'one two\n' } }, async (one) => {
  await one.key('Control+\\');
  await wait(400);
  const other = one.page.locator('.sp-list button');
  if (await other.count()) await other.first().click();
  await until(() => one.page.locator('.pane:visible').count(), (count) => count === 2);
  for (const side of [0, 1]) {
    await one.page.locator('.pane:visible .ProseMirror > p').nth(side).click();
    await wait(SETTLE);
    await one.key('Home');
    await wait(150);
    await one.key('Control+Shift+s');
    await opened(SAVE, one);
    await one.key('Escape');
    await closed(SAVE, one);
    await one.type(String(side));
    await wait(SETTLE);
  }
  assert.deepEqual((await one.page.locator('.pane:visible .ProseMirror > p').allInnerTexts()).map((line) => line.trim()), ['0one two', '1one two']);
}));
