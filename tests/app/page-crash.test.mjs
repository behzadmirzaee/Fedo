// A window whose page crashed or hangs (#128).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Fedo, SETTLE, until, wait, withFedo } from '../helpers/app.mjs';

/** `how`: Electron's own crash command, or the end of the process itself */
const endPage = (fedo, how) => fedo.app.evaluate(({ BrowserWindow }, real) => {
  const page = BrowserWindow.getAllWindows()[0].webContents;
  globalThis.isGone = false;
  page.once('render-process-gone', () => { globalThis.isGone = true; });
  if (real) page.forcefullyCrashRenderer(); else process.kill(page.getOSProcessId(), 'SIGKILL');
}, how === 'crash');
/** ends the page and waits until Electron tells of it */
async function crash(fedo, how = 'kill') {
  await endPage(fedo, how);
  assert.ok(await until(() => fedo.app.evaluate(() => globalThis.isGone), Boolean, 15000), 'Electron tells that the page is gone');
}
/** asks the page through the main process: a page that came back is a new one for the test */
const inPage = (fedo, code) => Promise.race([
  fedo.app.evaluate(({ BrowserWindow }, text) => BrowserWindow.getAllWindows()[0]?.webContents.executeJavaScript(text).catch(() => null), code),
  wait(1000).then(() => null), // a page that has crashed never answers
]);
const TEXT = "document.querySelector('.pane.active .ProseMirror')?.innerText ?? ''";
const isBack = (fedo, words) => until(async () => String(await inPage(fedo, TEXT)).includes(words), Boolean, 15000);
const count = (fedo) => fedo.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length);
/** answers the system's own message windows with this button */
const answerWith = (fedo, button) => fedo.app.evaluate(({ dialog }, response) => {
  globalThis.asked = [];
  dialog.showMessageBox = async (_win, { message }) => { globalThis.asked.push(message); return { response }; };
}, button);
const asked = (fedo) => fedo.app.evaluate(() => globalThis.asked);

/** there the command never ends the page's process (seen on Ubuntu 26.04, for two minutes); killing it works everywhere */
const NO_CRASH_COMMAND = process.env.GITHUB_ACTIONS ? "Electron's crash command does nothing on GitHub's machines" : false;
for (const how of ['crash', 'kill']) test(`after a ${how} the page comes back with its tabs and unsaved text, and × closes (#128)`, { skip: how === 'crash' && NO_CRASH_COMMAND }, withFedo({ files: { 'a.md': 'first\n', 'b.md': 'second\n' } }, async (fedo) => {
  await fedo.caretInFirst();
  await fedo.type(' not saved');
  await wait(1500);
  await crash(fedo, how);
  assert.ok(await isBack(fedo, 'second not saved'), await inPage(fedo, TEXT));
  assert.equal(await inPage(fedo, "document.querySelectorAll('.tab').length"), 2);
  const gone = fedo.gone();
  await fedo.app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0].close(); }).catch(() => {});
  assert.notEqual(await Promise.race([gone.then(() => 'closed'), wait(8000)]), undefined);
}));

test('a page that crashes again and again asks, and can be closed; the text comes back (#128)', async () => {
  const fedo = await Fedo.start({ files: { 'a.md': 'first\n' } });
  let again;
  try {
    await fedo.caretInFirst();
    await fedo.type(' not saved');
    await wait(1500);
    await answerWith(fedo, 1);
    const gone = fedo.gone();
    await crash(fedo);
    assert.ok(await isBack(fedo, 'not saved'));
    await crash(fedo);
    assert.ok(await isBack(fedo, 'not saved'));
    await endPage(fedo, 'kill'); // the third time the window closes
    assert.notEqual(await Promise.race([gone.then(() => 'closed'), wait(8000)]), undefined);
    again = await Fedo.start({ folder: fedo.dir, profile: fedo.profile });
    await wait(700);
    assert.match(await again.text(), /first not saved/);
  } finally { await (again ?? fedo).quit(); }
});

test('× on a page that hangs asks after a few seconds (#128)', withFedo({ files: { 'a.md': 'first\n' } }, async (fedo) => {
  await answerWith(fedo, 0);
  const close = () => fedo.app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0].close(); });
  void inPage(fedo, 'const end = Date.now() + 9000; while (Date.now() < end);');
  await wait(300);
  await close();
  assert.deepEqual(await until(() => asked(fedo), (list) => list.length, 8000), ['This window is not responding']);
  assert.equal(await count(fedo), 1);
}));

test('a page that waits for an answer about unsaved work is not taken for one that hangs', withFedo({ files: { 'a.md': 'first\n' } }, async (fedo) => {
  await answerWith(fedo, 1);
  await wait(SETTLE);
  await fedo.page.evaluate(() => { window.api.closeNow = async () => {}; });
  await fedo.app.evaluate(({ ipcMain }) => { ipcMain.removeHandler('win:close-now'); ipcMain.handle('win:close-now', () => {}); });
  await fedo.app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0].close(); });
  await wait(6000);
  assert.deepEqual(await asked(fedo), []);
  assert.equal(await count(fedo), 1);
}));
