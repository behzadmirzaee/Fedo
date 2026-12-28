// What was open or closed comes back: the session, unsaved text and Ctrl+Shift+T.
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { Fedo, SETTLE, until, wait } from '../helpers/app.mjs';

const running = new Set();
const start = async (options) => { const fedo = await Fedo.start(options); running.add(fedo); return fedo; };
after(async () => { for (const fedo of running) await fedo.quit(); });

/** closes the window and starts Fedo again with the same profile */
async function restart(fedo) {
  await fedo.closeWindow();
  running.delete(fedo);
  return start({ profile: fedo.profile, folder: fedo.dir });
}
const names = async (fedo) => (await fedo.tabs()).map((tab) => tab.name);
const front = async (fedo) => (await fedo.tabs()).find((tab) => tab.active)?.name;
const closeTab = async (fedo, name) => {
  await fedo.open(name);
  await fedo.key('Control+w');
  await until(async () => !(await names(fedo)).includes(name));
};
const typeAtEnd = async (fedo, text) => { await fedo.caretInFirst(); await fedo.type(text); await wait(SETTLE); };

test('after a restart the tabs, their group, the split view and the unsaved text are back', async () => {
  let fedo = await start({ files: { 'a.md': 'first\n', 'b.md': 'second\n', 'c.md': 'third\n' } });
  await fedo.page.locator('.tab', { hasText: 'b.md' }).click({ button: 'right' });
  await fedo.page.getByText('Add to new group', { exact: false }).first().click();
  await fedo.key('Escape');
  await fedo.open('b.md');
  await fedo.page.locator('.tab', { hasText: 'a.md' }).click({ button: 'right' });
  await fedo.page.getByText('beside', { exact: false }).first().click();
  await until(() => fedo.page.evaluate(() => document.body.classList.contains('split-on')));
  await fedo.open('c.md');
  await typeAtEnd(fedo, ' unsaved');
  const before = await names(fedo);

  fedo = await restart(fedo);
  assert.deepEqual(await names(fedo), before);
  assert.equal(await front(fedo), 'c.md');
  assert.equal(await fedo.text(), 'third unsaved');
  assert.equal(fedo.read('c.md'), 'third\n');
  assert.equal(await fedo.page.locator('.tab.grouped', { hasText: 'b.md' }).count(), 1);
  await fedo.open('b.md');
  assert.ok(await until(() => fedo.page.evaluate(() => document.body.classList.contains('split-on'))));
  assert.deepEqual(fedo.errors, []);
});

test('a document without a file comes back after a restart with its text', async () => {
  let fedo = await start({ files: { 'a.md': 'first\n' } });
  await fedo.key('Control+t');
  await until(async () => (await names(fedo)).length === 2);
  // the tab shows a moment before its caret is there, and letters typed in between go nowhere
  await fedo.page.waitForFunction(() => document.activeElement?.matches('.pane.active .ProseMirror'));
  await fedo.type('never saved');
  await wait(SETTLE);
  fedo = await restart(fedo);
  assert.equal((await names(fedo)).length, 2);
  assert.equal(await fedo.text(), 'never saved');
});

test('Ctrl+Shift+T brings a closed tab back to its place, with its unsaved text', async () => {
  const fedo = await start({ files: { 'a.md': 'first\n', 'b.md': 'second\n', 'c.md': 'third\n' } });
  await fedo.open('b.md');
  await typeAtEnd(fedo, ' more');
  await closeTab(fedo, 'b.md');
  assert.equal(fedo.read('b.md'), 'second\n');
  await fedo.key('Control+Shift+T');
  assert.ok(await until(async () => (await names(fedo)).includes('b.md')));
  await until(async () => (await fedo.text()) === 'second more');
  assert.deepEqual(await names(fedo), ['a.md', 'b.md', 'c.md']);
  assert.equal(await fedo.text(), 'second more');
});

test('a file opened again has the changes its tab was closed with, and can go back to the file', async () => {
  const fedo = await start({ files: { 'a.md': 'first\n', 'b.md': 'second\n' } });
  await fedo.open('b.md');
  await typeAtEnd(fedo, ' more');
  await closeTab(fedo, 'b.md');
  await fedo.open('b.md');
  assert.equal(await until(() => fedo.text(), (text) => text === 'second more'), 'second more');
  await fedo.page.locator('.doc-note button').first().click();
  assert.equal(await until(() => fedo.text(), (text) => text === 'second'), 'second');
});

test('a file changed while its unsaved text waited asks which one stays', async () => {
  let fedo = await start({ files: { 'a.md': 'first\n' } });
  await typeAtEnd(fedo, ' mine');
  await fedo.closeWindow();
  running.delete(fedo);
  fedo.write('a.md', 'theirs\n');
  fedo = await start({ profile: fedo.profile, folder: fedo.dir });
  assert.ok(await until(() => fedo.dialog()));
  assert.equal(await fedo.text(), 'first mine');
});
