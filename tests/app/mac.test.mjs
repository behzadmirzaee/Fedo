// What only a Mac has: the menu bar, its real keys, and the round buttons over the top bar. Skipped elsewhere.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Fedo, until, wait } from '../helpers/app.mjs';
import { ofSystem, press, pressPlace, selectKeyboard, shoot } from '../helpers/mac.mjs';

const only = { skip: process.platform !== 'darwin' && 'macOS only' };

const choose = (fedo, label) => fedo.app.evaluate(({ Menu }, name) => {
  Menu.getApplicationMenu().items.flatMap((menu) => menu.submenu.items).find((row) => row.label === name).click();
}, label);

const copied = async (fedo) => (await fedo.app.evaluate(({ clipboard }) => clipboard.readText())).trim();

const onMac = (name, { skip, ...options }, run) => test(name, { skip: only.skip || skip }, async () => {
  const fedo = await Fedo.start(options);
  try {
    await run(fedo);
    assert.deepEqual(fedo.errors, []);
  } finally { await fedo.quit(); }
});

onMac('the round buttons of the window cover nothing of the top bar', { files: { 'a.md': '# Title\n\nSome text\n' } }, async (fedo) => {
  shoot('english');
  const left = await fedo.page.evaluate(() => Math.min(...[...document.querySelectorAll('#topbar button, #topbar .tab')]
    .map((part) => part.getBoundingClientRect()).filter((box) => box.width).map((box) => box.left)));
  assert.ok(left >= 76, `the first button starts at ${left}`);
});

onMac('the menu bar is in the language of Fedo', { files: { 'a.md': '# عنوان\n\nمتن فارسی\n' }, settings: { uiLang: 'fa' } }, async (fedo) => {
  shoot('persian');
  const names = await until(() => fedo.app.evaluate(({ Menu }) => Menu.getApplicationMenu().items.map((menu) => menu.label)), (list) => list.includes('ویرایش'));
  assert.deepEqual(names, ['Fedo', 'فایل', 'ویرایش', 'نما', 'پنجره']);
});

onMac('a row of the menu bar does what its shortcut does', { files: { 'a.md': 'text\n' } }, async (fedo) => {
  await choose(fedo, 'New Document');
  assert.equal((await until(() => fedo.tabs(), (tabs) => tabs.length > 1)).length, 2);
  await choose(fedo, 'Replace');
  assert.ok(await until(() => fedo.page.locator('#findbar').isVisible()));
});

onMac('a shortcut pressed on the Mac runs once', { files: { 'a.md': 'text\n' } }, async (fedo) => {
  await press(fedo, 't', 'command');
  assert.equal((await fedo.tabs()).length, 2);
});

onMac('the shortcuts on the page are the ones of the Mac, and ⇧⌘2 opens the files, as ⇧⌘3 takes a picture of the screen', { files: { 'a.md': 'text\n' }, settings: { sidebar: true, sideFiles: false } }, async (fedo) => {
  await fedo.app.evaluate(({ app }) => { app.focus({ steal: true }); });
  await wait(300);
  await pressPlace(2, 'command', 'shift');
  assert.ok(await until(() => fedo.page.locator('#side-files').isVisible()));
  await press(fedo, ',', 'command');
  const keys = await until(() => fedo.page.evaluate(() => {
    [...document.querySelectorAll('.overlay button')].find((row) => row.textContent.trim() === 'Shortcuts')?.click();
    return [...document.querySelectorAll('.overlay .kb')].map((chips) => chips.textContent);
  }), (list) => list.length > 20);
  assert.ok(keys.includes('⇧⌘S'), keys.join(' '));
  assert.ok(!keys.some((key) => key.includes('Ctrl')), keys.join(' '));
  shoot('shortcuts');
});

onMac('cut, copy, paste and undo work with ⌘', { files: { 'a.md': 'first\n' } }, async (fedo) => {
  const copies = (text) => until(() => copied(fedo), (now) => now === text);
  const reads = (text) => until(() => fedo.text(), (now) => now === text);
  await fedo.caretInFirst();
  await press(fedo, 'a', 'command');
  await press(fedo, 'c', 'command');
  assert.equal(await copies('first'), 'first');
  await fedo.key('ArrowRight');
  await press(fedo, 'v', 'command');
  assert.equal(await reads('firstfirst'), 'firstfirst');
  await press(fedo, 'z', 'command');
  assert.equal(await reads('first'), 'first');
  await press(fedo, 'a', 'command');
  await press(fedo, 'x', 'command');
  assert.equal(await reads(''), '');
});

onMac('⌘→ and ⌘← stay in the table cell that was clicked', { files: { 'a.md': 'text\n\n| One | Two |\n| --- | --- |\n| a | b |\n\nend\n' } }, async (fedo) => {
  const cells = fedo.page.locator('.pane.active th');
  const clickCell = async (cell) => {
    await cell.click();
    await cell.locator('.ProseMirror-selectednode').waitFor();
  };
  await clickCell(cells.first());
  await fedo.key('Meta+ArrowRight');
  await fedo.type(' more');
  await clickCell(cells.last());
  await fedo.key('Meta+ArrowLeft');
  await fedo.type('Not ');
  assert.deepEqual((await cells.allInnerTexts()).map((text) => text.trim()), ['One more', 'Not Two']);
});

onMac('⌘Q ends Fedo and keeps what was not saved', { files: { 'a.md': 'first\n' } }, async (fedo) => {
  await fedo.caretInFirst();
  await fedo.type(' and more');
  await wait(500);
  const gone = fedo.gone().then(() => true);
  await press(fedo, 'q', 'command');
  assert.equal(await Promise.race([gone, wait(10000)]), true);
  const again = await Fedo.start({ folder: fedo.dir, profile: fedo.profile });
  try { assert.equal(await again.text(), 'first and more'); } finally { await again.quit({ keep: true }); }
});

onMac('Persian is typed with the Persian keyboard, and the shortcuts work with it', { files: { 'a.md': '' } }, async (fedo) => {
  selectKeyboard('com.apple.keylayout.Persian-ISIRI2901');
  try {
    await fedo.app.evaluate(({ app }) => { app.focus({ steal: true }); });
    await fedo.page.locator('.pane.active .ProseMirror').click();
    for (const place of ['s', 'g', 'h', 'l']) await pressPlace(place);
    assert.equal(await until(() => fedo.text(), (text) => text.length === 4), 'سلام');
    assert.equal(await fedo.page.evaluate(() => getComputedStyle(document.querySelector('.pane.active .ProseMirror > p')).direction), 'rtl');
    await pressPlace('a', 'command');
    await pressPlace('c', 'command');
    assert.equal(await until(() => copied(fedo), (text) => text === 'سلام'), 'سلام');
    await fedo.key('ArrowLeft');
    await pressPlace('v', 'command');
    assert.equal(await until(() => fedo.text(), (text) => text.length === 8), 'سلامسلام');
    await pressPlace('s', 'command');
    assert.equal(await until(() => fedo.read('a.md').trim(), Boolean), 'سلامسلام');
    shoot('persian-typed');
  } finally { selectKeyboard('com.apple.keylayout.US'); }
});

const NO_PANEL = process.arch !== 'arm64' && 'the Intel Macs of GitHub did not show this window, in TextEdit neither';
onMac('the window for opening files is the one of macOS', { files: { 'a.md': 'first\n', 'b.md': 'second\n' }, open: ['a.md'], skip: NO_PANEL }, async (fedo) => {
  const panel = fedo.app.evaluate(({ BrowserWindow }) => new Promise((shown) => {
    BrowserWindow.getAllWindows()[0].once('sheet-begin', () => { shown(true); });
  }));
  await press(fedo, 'o', 'command');
  assert.equal(await Promise.race([panel, wait(30000)]), true);
  await wait(3000);
  shoot('open-panel');
  ofSystem('keystroke "g" using {command down, shift down}');
  await wait(2000);
  ofSystem(`keystroke "${fedo.path('b.md')}"`);
  await wait(2000);
  shoot('open-panel-path');
  for (let i = 0; i < 2; i++) { ofSystem('key code 36'); await wait(2000); }
  assert.equal(await until(() => fedo.text(), (text) => text === 'second'), 'second');
});

onMac('a key of an AI service is locked by the Mac and is there after a restart', { files: { 'a.md': 'text\n' } }, async (fedo) => {
  const info = (one) => one.page.evaluate(() => window.api.aiKeyInfo('gemini'));
  await fedo.page.evaluate(() => window.api.aiKeySet('gemini', 'made-up-key-for-a-test'));
  assert.equal((await info(fedo)).has, true);
  await fedo.closeWindow();
  const again = await Fedo.start({ folder: fedo.dir, profile: fedo.profile });
  try {
    assert.equal((await info(again)).has, true);
    assert.equal(JSON.parse(again.read('profile/ai-keys.json')).gemini.enc, true);
  } finally { await again.quit({ keep: true }); }
});
