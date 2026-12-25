// «Save as» over a file that is open in another tab leaves one tab for it (#150).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SETTLE, until, wait, withFedo } from '../helpers/app.mjs';

async function saveAsName(fedo, name) {
  await fedo.key('Control+Shift+s');
  const field = fedo.page.locator('.save-modal input[type="text"]').first();
  await field.fill(name);
  await fedo.key('Enter');
}
const versions = (fedo, name) => fedo.page.evaluate((path) => window.api.historyList(path).then((list) => Promise.all(list.map((item) => window.api.historyRead(path, item.id)))), fedo.path(name));

for (const unsaved of [false, true]) {
  test(`the other tab ${unsaved ? 'with unsaved text ' : ''}goes, its text stays in the versions (#150)`, withFedo({ files: { 'one.md': 'first\n', 'two.md': 'second\n' } }, async (fedo) => {
    if (unsaved) { await fedo.open('two.md'); await fedo.caretInFirst(); await fedo.type(' not saved'); await wait(SETTLE); }
    await fedo.open('one.md');
    await saveAsName(fedo, 'two');
    assert.match(await until(() => fedo.dialog()) ?? '', /Open in another tab/);
    await fedo.press('Overwrite');
    await until(async () => (await fedo.tabs()).length === 1);
    await wait(500);
    assert.deepEqual((await fedo.tabs()).map((tab) => [tab.name, tab.dirty, tab.active]), [['two.md', false, true]]);
    assert.equal(fedo.read('two.md'), 'first\n');
    const kept = (await versions(fedo, 'two.md')).map((version) => (typeof version === 'string' ? version : version?.content ?? JSON.stringify(version)));
    assert.ok(kept.some((text) => text.includes(unsaved ? 'second not saved' : 'first')), JSON.stringify(kept));
    // saving goes on without questions
    for (const word of [' a', ' b', ' c']) {
      await fedo.page.evaluate(() => { document.querySelector('.pane.active .ProseMirror').focus(); });
      await fedo.type(word);
      await wait(SETTLE);
      await fedo.save();
      await wait(500);
      assert.equal(await fedo.dialog(), null);
    }
    assert.match(fedo.read('two.md'), /a/);
    // and the file is still watched
    fedo.write('two.md', 'changed outside\n');
    assert.ok(await until(async () => (await fedo.text()) === 'changed outside'), await fedo.text());
  }));
}

test('a new name leaves the other tab alone (#150)', withFedo({ files: { 'one.md': 'first\n', 'two.md': 'second\n' } }, async (fedo) => {
  await fedo.open('one.md');
  await saveAsName(fedo, 'three');
  await until(async () => (await fedo.tabs()).some((tab) => tab.name === 'three.md'));
  assert.deepEqual((await fedo.tabs()).map((tab) => tab.name).sort(), ['three.md', 'two.md']);
}));
