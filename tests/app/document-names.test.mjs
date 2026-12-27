// The name of a document without a file: its first words, the same in every place (#219).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { Fedo, SETTLE, until, wait, withFedo } from '../helpers/app.mjs';
import { withTelegramDoc } from '../helpers/telegram.mjs';

/** longer than the pause after which a tab takes its new name */
const NAMED = 1200;
const front = async (fedo) => (await fedo.tabs()).find((tab) => tab.active)?.name;
const isNamed = async (fedo, name) => assert.equal(await until(() => front(fedo), (now) => now === name, 4000), name);

async function rename(fedo, name) {
  await fedo.page.locator('.tab.active').dblclick();
  await fedo.page.locator('.t-rename').fill(name);
  await fedo.key('Enter');
}
async function newLineOnTop(fedo, text) {
  await wait(SETTLE); // the text gets the caret back a moment after a window or a rename
  await fedo.key('Control+Home');
  await fedo.type(text);
  await fedo.key('Enter');
  await wait(NAMED);
}

test('the tab, the window, the save window and the closing message say the same name (#219)', withFedo({}, async (fedo) => {
  const { page } = fedo;
  await isNamed(fedo, 'Untitled');
  await fedo.type('Shopping today');
  await isNamed(fedo, 'Shopping today');
  assert.match(await page.title(), /Shopping today · Fedo/);
  await fedo.key('Enter');
  await fedo.type('## Sources');
  await wait(NAMED);
  assert.equal(await front(fedo), 'Shopping today', 'a later heading does not take its place');

  await fedo.key('Control+s');
  assert.equal(await page.locator('#sv-name').inputValue(), 'Shopping today');
  await fedo.key('Escape');
  await fedo.key('Control+t');
  await fedo.key('Control+Shift+Tab');
  await isNamed(fedo, 'Shopping today');
  await fedo.key('Control+w');
  assert.ok(await until(async () => (await fedo.toasts()).some((toast) => toast.includes('Shopping today'))));
  assert.deepEqual(fedo.errors, []);
}));

test('a saved file keeps its name when its first line changes (#219)', withFedo({}, async (fedo) => {
  await fedo.type('First plan');
  await isNamed(fedo, 'First plan');
  await fedo.key('Control+s');
  await fedo.page.locator('#sv-name').waitFor();
  await fedo.key('Enter');
  await isNamed(fedo, 'First plan.md');
  await newLineOnTop(fedo, 'Second plan');
  assert.equal(await front(fedo), 'First plan.md');
  await fedo.save();
  assert.match(fedo.read('First plan.md'), /^Second plan/);
  assert.equal(existsSync(fedo.path('Second plan.md')), false);
}));

test('a name given by hand stays, and clearing it brings the first words back (#219)', withFedo({}, async (fedo) => {
  await fedo.type('First words');
  await isNamed(fedo, 'First words');
  await rename(fedo, 'My name');
  await newLineOnTop(fedo, 'Other words');
  assert.equal(await front(fedo), 'My name');
  await rename(fedo, '');
  await isNamed(fedo, 'Other words');
}));

test('typing does not end a rename that has just begun (#219)', withFedo({}, async (fedo) => {
  await fedo.type('First words');
  await wait(SETTLE); // the tab has not taken its name yet
  await fedo.page.locator('.tab.active').dblclick();
  await fedo.page.locator('.t-rename:focus').waitFor(); // the field takes the keys one frame later
  await fedo.type('My na');
  await wait(NAMED);
  await fedo.type('me');
  await fedo.key('Enter');
  await isNamed(fedo, 'My name');
}));

test('the first words name the document again after a restart (#219)', async () => {
  const first = await Fedo.start({});
  let second;
  try {
    await first.type('Kept words');
    await isNamed(first, 'Kept words');
    await first.closeWindow();
    second = await Fedo.start({ profile: first.profile, folder: first.dir });
    await isNamed(second, 'Kept words');
  } finally {
    await second?.quit({ keep: true });
    await first.quit();
  }
});

test('a document saved in Telegram alone keeps the name it was saved with (#219)', withTelegramDoc('one\n', async (fedo) => {
  await fedo.page.locator('#btn-menu').click();
  await fedo.page.locator('.menu .mi', { hasText: 'Open from Telegram' }).click();
  await fedo.page.locator('.qo-list .qo-item').first().waitFor();
  await fedo.key('Enter');
  await until(async () => (await fedo.text()).startsWith('one'));
  await wait(200);
  const name = await front(fedo);
  assert.notEqual(name, 'one');
  await fedo.page.locator('.pane.active .ProseMirror').click();
  await newLineOnTop(fedo, 'another beginning');
  assert.equal(await front(fedo), name);
  await fedo.save();
  assert.equal(await front(fedo), name);
}));
