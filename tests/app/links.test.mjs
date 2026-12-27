// Links in a document: what may run is only opened after a question (#129); a site without https still is a site (#155).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SETTLE, until, wait, withFedo } from '../helpers/app.mjs';

/** keeps what would have been opened, instead of opening it */
async function watch(fedo) {
  await fedo.app.evaluate(({ shell }) => {
    globalThis.opened = [];
    shell.openPath = (path) => { globalThis.opened.push(path); return Promise.resolve(''); };
    shell.openExternal = (url) => { globalThis.opened.push(url); return Promise.resolve(); };
    shell.showItemInFolder = (path) => { globalThis.opened.push('folder of ' + path); };
  });
}
const opened = (fedo) => fedo.app.evaluate(() => globalThis.opened.splice(0));
const press = (fedo, text) => fedo.page.locator('.pane.active .ProseMirror a', { hasText: new RegExp(`^${text}$`) }).first().click({ modifiers: ['ControlOrMeta'] });
const link = (address) => `[${address.replace(/\W/g, '')}](${address})`;
const nameOf = (address) => address.replace(/\W/g, '');

const LINKS = ['setup.bat', 'tool.exe', 'doc.pdf', 'missing.exe', 'missing.pdf', '//server/share/run.pdf', '//server/share/note.md', 'folder', 'https://example.com', 'example.org/page', 'taken.com', 'note.md', 'info@example.com'];
const FILES = { 'a.md': LINKS.map(link).join('\n\n') + '\n', 'setup.bat': 'x', 'tool.exe': 'x', 'doc.pdf': 'x', 'folder/x.txt': 'x', 'taken.com': 'x', 'note.md': 'the note\n' };

test('what may run asks first, and the rest opens as before (#129, #155)', withFedo({ files: FILES, open: ['a.md'] }, async (fedo) => {
  await watch(fedo);
  for (const [address, result] of [['doc.pdf', 'doc.pdf'], ['folder', 'folder'], ['https://example.com', 'https://example.com'], ['example.org/page', 'https://example.org/page'], ['info@example.com', 'mailto:info@example.com']]) {
    await press(fedo, nameOf(address));
    const [first] = await until(() => opened(fedo), (list) => list.length);
    assert.ok(first?.replace(/\/$/, '').endsWith(result), `${address}: ${first}`);
    assert.equal(await fedo.dialog(), null, address);
  }
  for (const address of ['setup.bat', 'tool.exe', 'taken.com', '//server/share/run.pdf', '//server/share/note.md']) {
    await press(fedo, nameOf(address));
    assert.match(await until(() => fedo.dialog()) ?? '', /only if you trust/, address);
    await fedo.press('Cancel');
    await wait(150);
    assert.deepEqual(await opened(fedo), [], address);
  }
  await press(fedo, 'toolexe');
  await until(() => fedo.dialog());
  await fedo.key('Enter'); // the safe button
  assert.match((await until(() => opened(fedo), (list) => list.length))[0] ?? '', /^folder of .*tool\.exe$/);
  await press(fedo, 'toolexe');
  await until(() => fedo.dialog());
  await fedo.press('Open');
  assert.match((await until(() => opened(fedo), (list) => list.length))[0] ?? '', /tool\.exe$/);
  for (const address of ['missing.exe', 'missing.pdf']) {
    await press(fedo, nameOf(address));
    assert.ok(await until(async () => (await fedo.toasts()).some((toast) => toast.includes(address))), address);
  }
  await press(fedo, 'notemd');
  assert.ok(await until(async () => (await fedo.text()) === 'the note'));
  assert.deepEqual(await opened(fedo), []);
}));

test('safe mode changes nothing about that (#129)', withFedo({ files: FILES, open: ['a.md'] }, async (fedo) => {
  await watch(fedo);
  await fedo.key('F8');
  await press(fedo, 'toolexe');
  assert.match(await until(() => fedo.dialog()) ?? '', /only if you trust/);
  assert.deepEqual(await opened(fedo), []);
}));

/** makes a link of the first word through the right-click menu */
async function linkFirstWord(fedo, typed) {
  await fedo.page.locator('.pane.active .ProseMirror > p').first().dblclick({ position: { x: 8, y: 10 } });
  await fedo.page.locator('.pane.active .ProseMirror > p').first().click({ button: 'right', position: { x: 8, y: 10 } });
  await fedo.page.locator('[title="Link"]:visible, [aria-label="Link"]:visible').last().click();
  await fedo.page.locator('.dialog input').fill(typed);
  await fedo.key('Enter');
  await wait(400);
}
for (const [typed, written] of [['example.com', '[word](https://example.com) rest\n'], ['info@example.com', '[word](mailto:info@example.com) rest\n'], ['note.md', '[word](note.md) rest\n'], ['https://', 'word rest\n']]) {
  test(`the link window: «${typed}» (#155)`, withFedo({ files: { 'a.md': 'word rest\n' } }, async (fedo) => {
    await linkFirstWord(fedo, typed);
    await fedo.save();
    assert.equal(fedo.read('a.md'), written);
  }));
}

const BOX = '.pane.active .milkdown-link-preview[data-show="true"]';
/** the pointer goes to a link and rests there until the box with its address is open */
async function openBox(fedo, address) {
  const link = fedo.page.locator('.pane.active .ProseMirror a', { hasText: new RegExp(`^${nameOf(address)}$`) }).first();
  const shown = fedo.page.locator(`${BOX} .link-display`);
  const text = await until(async () => {
    await fedo.page.mouse.move(5, 300);
    await link.hover();
    await wait(250);
    return (await shown.count()) ? shown.textContent() : null;
  }, (found) => found === address);
  assert.equal(text, address);
}
/** a plain click on the address in the box that opens above a link */
async function pressAddress(fedo, address) {
  await openBox(fedo, address);
  await fedo.page.locator(`${BOX} .link-display`).click();
}
test('the address above a link opens with a plain click (#157)', withFedo({ files: { ...FILES, 'a.md': `${FILES['a.md']}\n[theend](#the-end)\n\n${'line\n\n'.repeat(60)}## The end\n` }, open: ['a.md'] }, async (fedo) => {
  await watch(fedo);
  for (const [address, result] of [['doc.pdf', 'doc.pdf'], ['https://example.com', 'https://example.com'], ['example.org/page', 'https://example.org/page'], ['info@example.com', 'mailto:info@example.com']]) {
    await pressAddress(fedo, address);
    const [first, ...more] = await until(() => opened(fedo), (list) => list.length);
    assert.ok(first?.replace(/\/$/, '').endsWith(result), `${address}: ${first}`);
    await wait(200);
    assert.deepEqual([...more, ...await opened(fedo)], [], `${address} opens once`);
  }
  await pressAddress(fedo, 'tool.exe');
  assert.match(await until(() => fedo.dialog()) ?? '', /only if you trust/);
  await fedo.press('Cancel');
  assert.deepEqual(await opened(fedo), []);
  await fedo.page.locator('.pane.active .ProseMirror a', { hasText: /^missingpdf$/ }).click(); // back from the question to the text
  await pressAddress(fedo, 'missing.pdf');
  assert.ok(await until(async () => (await fedo.toasts()).some((toast) => toast.includes('missing.pdf'))));
  await pressAddress(fedo, '#the-end');
  const top = () => fedo.page.evaluate(() => Math.round(document.querySelector('.pane.active').scrollTop));
  assert.ok(await until(top, (y) => y > 500) > 500, 'the page goes to the heading');
  await wait(900);
  assert.ok(await top() > 500, 'and stays there');
  await fedo.page.evaluate(() => { document.querySelector('.pane.active').scrollTop = 0; });
  await wait(300);
  await pressAddress(fedo, 'note.md');
  assert.ok(await until(async () => (await fedo.text()) === 'the note'));
  assert.deepEqual(fedo.errors, []);
}));

test('a plain click on the link itself still opens nothing, and the buttons of the box work (#157)', withFedo({ files: { 'a.md': '[notemd](note.md)\n', 'note.md': 'the note\n' }, open: ['a.md'] }, async (fedo) => {
  await fedo.page.locator('.pane.active .ProseMirror a').click();
  await wait(500);
  assert.equal(await fedo.text(), 'notemd');
  await openBox(fedo, 'note.md');
  await fedo.page.locator(`${BOX} .link-edit-button`).click();
  const input = fedo.page.locator('.pane.active .milkdown-link-edit input');
  const hasFocus = (locator) => locator.evaluate((node) => node === document.activeElement);
  assert.ok(await until(() => hasFocus(input)));
  assert.equal(await input.inputValue(), 'note.md');
  await fedo.key('Escape');
  assert.ok(await until(() => hasFocus(fedo.page.locator('.pane.active .ProseMirror'))), 'the text has the focus again');
  await openBox(fedo, 'note.md');
  await fedo.page.locator(`${BOX} .link-remove-button`).click();
  await wait(SETTLE);
  await fedo.save();
  assert.equal(fedo.read('a.md'), 'notemd\n');
}));
