// What only a Mac has: the menu bar, its real keys, and the round buttons over the top bar. Skipped elsewhere.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { Fedo, until, wait } from '../helpers/app.mjs';

const only = { skip: process.platform !== 'darwin' && 'macOS only' };
const SHOTS = process.env.FEDO_SHOTS;

/** the whole screen as a person sees it, for looking at after the run */
function shoot(name) {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  execFileSync('screencapture', ['-x', join(SHOTS, `${name}.png`)]);
}

/** a key pressed on the Mac itself: the ones of playwright go to the page and never reach the menu bar */
async function press(fedo, key, ...held) {
  await fedo.app.evaluate(({ app }) => { app.focus({ steal: true }); });
  await wait(300);
  execFileSync('osascript', ['-e', `tell application "System Events" to keystroke "${key}" using {${held.map((name) => `${name} down`).join(', ')}}`], { timeout: 20000 });
  await wait(500);
}

const choose = (fedo, label) => fedo.app.evaluate(({ Menu }, name) => {
  Menu.getApplicationMenu().items.flatMap((menu) => menu.submenu.items).find((row) => row.label === name).click();
}, label);

const onMac = (name, options, run) => test(name, only, async () => {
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

onMac('cut, copy, paste and undo work with ⌘', { files: { 'a.md': 'first\n' } }, async (fedo) => {
  await fedo.caretInFirst();
  await press(fedo, 'a', 'command');
  await press(fedo, 'c', 'command');
  assert.equal((await fedo.app.evaluate(({ clipboard }) => clipboard.readText())).trim(), 'first');
  await fedo.key('ArrowRight');
  await press(fedo, 'v', 'command');
  assert.equal(await fedo.text(), 'firstfirst');
  await press(fedo, 'z', 'command');
  assert.equal(await fedo.text(), 'first');
  await press(fedo, 'a', 'command');
  await press(fedo, 'x', 'command');
  assert.equal(await fedo.text(), '');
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
