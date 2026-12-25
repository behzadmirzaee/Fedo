// Another program changed the file and the system did not tell of it (#138).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SETTLE, until, wait, withFedo } from '../helpers/app.mjs';

/** changes of files are not told, as on some network drives */
const deaf = (fedo) => fedo.app.evaluate(({ BrowserWindow }) => {
  const { webContents } = BrowserWindow.getAllWindows()[0];
  const { send } = webContents;
  webContents.send = (channel, ...args) => { if (channel !== 'file-changed') send.call(webContents, channel, ...args); };
});
const versions = (fedo, name) => fedo.page.evaluate((path) => window.api.historyList(path).then((list) => Promise.all(list.map((item) => window.api.historyRead(path, item.id)))), fedo.path(name));
async function typeInto(fedo, text) { await fedo.caretInFirst(); await fedo.type(text); await wait(SETTLE); }

for (const [answer, shown, onDisk, kept] of [['Keep my version', 'text mine', 'text mine\n', 'theirs\n'], ['Load new version', 'theirs', 'theirs\n', 'text mine\n']]) {
  test(`saving over it asks first; «${answer}» (#138)`, withFedo({ files: { 'a.md': 'text\n' } }, async (fedo) => {
    await deaf(fedo);
    await typeInto(fedo, ' mine');
    fedo.write('a.md', 'theirs\n');
    await fedo.key('Control+s');
    assert.ok(await until(() => fedo.dialog()), 'asked');
    assert.equal(fedo.read('a.md'), 'theirs\n');
    await fedo.press(answer);
    await until(() => fedo.read('a.md') === onDisk);
    await wait(500);
    assert.deepEqual([fedo.read('a.md'), await fedo.text(), (await fedo.tabs())[0].dirty, await fedo.dialog()], [onDisk, shown, false, null]);
    assert.ok((await versions(fedo, 'a.md')).includes(kept), 'the other text is among the versions');
  }));
}
test('without changes of its own the document just shows the new text (#138)', withFedo({ files: { 'a.md': 'text\n' } }, async (fedo) => {
  await deaf(fedo);
  fedo.write('a.md', 'theirs\n');
  await fedo.key('Control+s');
  assert.ok(await until(async () => (await fedo.text()) === 'theirs'));
  assert.equal(fedo.read('a.md'), 'theirs\n');
  fedo.write('a.md', 'theirs again\n');
  await wait(3200);
  await fedo.page.evaluate(() => { window.dispatchEvent(new Event('focus')); });
  assert.ok(await until(async () => (await fedo.text()) === 'theirs again'), 'on coming back to the window');
  assert.equal(await fedo.dialog(), null);
}));
test('saving many times, with a slow disk and going in and out of the window, asks nothing (#138)', withFedo({ files: { 'a.md': 'text\n' } }, async (fedo) => {
  await fedo.answer('file:write', async (_extra, path, content) => {
    const fs = require('node:fs/promises');
    await fs.writeFile(path, content);
    const { mtimeMs } = await fs.stat(path);
    await new Promise((done) => { setTimeout(done, 700); });
    return { mtime: mtimeMs };
  });
  await fedo.page.evaluate(() => { setInterval(() => { window.dispatchEvent(new Event('focus')); }, 100); });
  for (const word of [' a', ' b', ' c', ' d']) {
    await typeInto(fedo, word);
    await fedo.key('Control+s');
    await wait(300);
    await fedo.type('!');
    await wait(1100);
    assert.equal(await fedo.dialog(), null, word);
  }
  await fedo.save();
  assert.equal(fedo.read('a.md'), 'text a! b! c! d!\n');
  assert.deepEqual((await fedo.toasts()).filter((toast) => /updated/i.test(toast)), []);
}));
