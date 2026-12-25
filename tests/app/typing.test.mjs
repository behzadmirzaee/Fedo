// What was typed is never lost: while a file is being written, right before a change of view, and after closing.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Fedo, SETTLE, until, wait, withFedo } from '../helpers/app.mjs';

/** the disk takes this long for every document */
const slowDisk = (fedo, ms) => fedo.answer('file:write', async (delay, path, content) => {
  const fs = require('node:fs/promises');
  await new Promise((done) => { setTimeout(done, delay); });
  await fs.writeFile(path, content);
  return { mtime: (await fs.stat(path)).mtimeMs };
}, ms);

for (const [view, ms] of [['page', 50], ['page', 400], ['page', 1200], ['source', 50], ['source', 400]]) {
  test(`text typed while the file is written (${view}, ${ms} ms) is still unsaved, and comes back (#122)`, async () => {
    const fedo = await Fedo.start({ files: { 'a.md': 'hello\n' } });
    let again;
    try {
      await slowDisk(fedo, ms);
      if (view === 'source') { await fedo.key('Control+/'); await wait(SETTLE); await fedo.page.locator('.pane.active .source .cm-content').click(); await fedo.key('Control+Home'); await fedo.key('End'); }
      else await fedo.caretInFirst();
      await fedo.type(' first');
      await wait(SETTLE);
      await fedo.key('Control+s');
      await fedo.type(' second');
      await wait(ms + 1500);
      assert.equal(fedo.read('a.md'), 'hello first\n');
      assert.equal((await fedo.tabs())[0].dirty, true);
      await fedo.closeWindow();
      again = await Fedo.start({ folder: fedo.dir, profile: fedo.profile });
      await wait(600);
      assert.match(view === 'source' ? await again.page.locator('.pane.active .source .cm-content').innerText() : await again.text(), /hello first second/);
    } finally { await (again ?? fedo).quit(); }
  });
}

test('saving again after that writes everything (#122)', withFedo({ files: { 'a.md': 'hello\n' } }, async (fedo) => {
  await slowDisk(fedo, 400);
  await fedo.caretInFirst();
  await fedo.type(' first');
  await wait(SETTLE);
  await fedo.key('Control+s');
  await fedo.type(' second');
  await wait(1200);
  await fedo.save();
  assert.equal(await until(() => fedo.read('a.md'), (text) => text.includes('second')), 'hello first second\n');
  assert.equal((await fedo.tabs())[0].dirty, false);
}));

test('a first save, and one under another name, while typing (#122)', withFedo({}, async (fedo) => {
  await slowDisk(fedo, 500);
  await fedo.page.locator('.pane.active .ProseMirror').click();
  await fedo.type('note');
  await wait(SETTLE);
  for (const [keys, name] of [['Control+s', 'one'], ['Control+Shift+s', 'two']]) {
    await fedo.key(keys);
    await fedo.page.locator('#sv-name').fill(name);
    await wait(300);
    await fedo.page.locator('.save-modal .primary').last().click();
    await until(() => fedo.page.locator('.save-modal').count(), (n) => n === 0);
    await fedo.page.locator('.pane.active .ProseMirror > p').first().click();
    await fedo.key('End');
    await fedo.type(` ${name}`);
    await wait(1300);
    assert.equal((await fedo.tabs())[0].dirty, true);
  }
  await fedo.save();
  assert.equal(fedo.read('one.md'), 'note\n');
  assert.equal(await until(() => fedo.read('two.md'), (text) => text.includes('two')), 'note one two\n');
}));

test('a save without typing leaves nothing unsaved', withFedo({ files: { 'a.md': 'hello\n' } }, async (fedo) => {
  await slowDisk(fedo, 300);
  await fedo.caretInFirst();
  await fedo.type(' first');
  await fedo.key('Control+s');
  await until(async () => !(await fedo.tabs())[0].dirty);
  await wait(800);
  assert.equal((await fedo.tabs())[0].dirty, false);
  assert.equal(fedo.read('a.md'), 'hello first\n');
}));

test('Ctrl+/ right after typing keeps the last letters (#133)', withFedo({ files: { 'a.md': 'hello\n' } }, async (fedo) => {
  for (const ms of [0, 50, 150, 400]) {
    await fedo.caretInFirst();
    await fedo.type(` w${ms}`);
    await wait(ms);
    await fedo.key('Control+/');
    await wait(SETTLE);
    assert.match(await fedo.page.locator('.pane.active .source .cm-content').innerText(), new RegExp(` w${ms}$`, 'm'));
    await fedo.key('Control+/');
    await wait(SETTLE);
    assert.match(await fedo.text(), new RegExp(` w${ms}$`, 'm'));
  }
  await fedo.save();
  assert.equal(fedo.read('a.md'), 'hello w0 w50 w150 w400\n');
}));

test('closing the window right after typing keeps the text', async () => {
  const fedo = await Fedo.start({ files: { 'a.md': 'hello\n' } });
  await fedo.caretInFirst();
  await fedo.type(' unsaved');
  await fedo.closeWindow();
  const again = await Fedo.start({ folder: fedo.dir, profile: fedo.profile });
  try {
    await wait(600);
    assert.equal(await again.text(), 'hello unsaved');
    assert.equal(again.read('a.md'), 'hello\n');
  } finally { await again.quit(); }
});

test('save all right after typing keeps the last letters (#180)', withFedo({ files: { 'a.md': 'hello\n', 'b.md': 'other\n' } }, async (fedo) => {
  for (const name of ['a.md', 'b.md']) {
    await fedo.open(name);
    await fedo.caretInFirst();
    await wait(SETTLE);
    await fedo.type(' X');
  }
  await fedo.key('Control+Alt+s');
  await until(async () => (await fedo.tabs()).every((tab) => !tab.dirty) && fedo.read('b.md') !== 'other\n', Boolean, 3000);
  assert.deepEqual([fedo.read('a.md'), fedo.read('b.md')], ['hello X\n', 'other X\n']);
}));
