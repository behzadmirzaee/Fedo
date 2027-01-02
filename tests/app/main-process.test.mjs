// What the page asks of Electron itself: files, pictures, exports and windows (#141).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { Fedo, secondWindow, until, wait, withFedo } from '../helpers/app.mjs';

const ask = (page, name, ...args) => page.evaluate(([method, values]) => window.api[method](...values), [name, args]);
const DOT = [137, 80, 78, 71];
const session = (fedo) => JSON.parse(readFileSync(join(fedo.profile, 'session.json'), 'utf8'));
const windowCount = (fedo) => fedo.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length);
/** the system's own windows for files, answered with `path`; gives back what they were asked */
const answerPickers = (fedo, path) => fedo.app.evaluate(({ dialog }, file) => {
  globalThis.asked = [];
  const answer = (_win, options) => {
    globalThis.asked.push(options);
    return Promise.resolve(file ? { canceled: false, filePath: file, filePaths: [file] } : { canceled: true, filePath: '', filePaths: [] });
  };
  Object.assign(dialog, { showOpenDialog: answer, showSaveDialog: answer });
}, path);
const asked = (fedo) => fedo.app.evaluate(() => globalThis.asked.splice(0));

test('files are written, read, renamed and listed', withFedo({ files: { 'a.md': 'text\n' } }, async (fedo) => {
  const { page } = fedo;
  const { mtime } = await ask(page, 'writeFile', fedo.path('deep/er/new.md'), 'سلام\n');
  assert.deepEqual(await ask(page, 'readFile', fedo.path('deep/er/new.md')), { content: 'سلام\n', encoding: 'utf-8', mtime });
  assert.deepEqual(await ask(page, 'stat', fedo.path('deep/er/new.md')), { mtime, size: 9, exists: true });
  assert.deepEqual(await ask(page, 'stat', fedo.path('none.md')), { exists: false });
  assert.deepEqual(await ask(page, 'renameFile', fedo.path('deep/er/new.md'), fedo.path('a.md')), { ok: false, exists: true });
  assert.deepEqual(await ask(page, 'renameFile', fedo.path('deep/er/new.md'), fedo.path('deep/b.md')), { ok: true });
  assert.equal((await ask(page, 'renameFile', fedo.path('gone.md'), fedo.path('c.md'))).ok, false);
  for (const name of ['deep/.hidden.md', 'deep/node_modules/x.md', 'deep/photo.png', 'deep/zoo/z.txt']) fedo.write(name, 'x');
  const named = (items) => items.map((item) => (item.type === 'dir' ? { [item.name]: named(item.children) } : item.name));
  assert.deepEqual(named(await ask(page, 'tree', fedo.path('deep'))), [{ zoo: ['z.txt'] }, 'b.md']);
  assert.equal(await ask(page, 'reveal', fedo.path('none.md')), false);
  assert.deepEqual(fedo.errors, []);
}));

test('the windows for choosing files ask for the right thing, and «cancel» gives nothing', withFedo({ files: { 'a.md': 'text\n', 'far/p.png': 'x' } }, async (fedo) => {
  const { page } = fedo;
  await answerPickers(fedo, fedo.path('far/p.png'));
  assert.deepEqual(await ask(page, 'openDialog'), [fedo.path('far/p.png')]);
  assert.equal(await ask(page, 'openFolderDialog'), fedo.path('far/p.png'));
  assert.equal(await ask(page, 'saveDialog', ''), fedo.path('far/p.png'));
  const [open, folder, save] = await asked(fedo);
  assert.deepEqual([open.properties, open.filters.map(({ name }) => name)], [['openFile', 'multiSelections'], ['Markdown', 'All files']]);
  assert.deepEqual(folder.properties, ['openDirectory']);
  assert.equal(save.defaultPath, fedo.path('far/Untitled.md'));
  assert.deepEqual(await ask(page, 'pickImage', null), { absolute: fedo.path('far/p.png') });
  assert.deepEqual(await ask(page, 'pickImage', fedo.path('a.md')), { relative: 'far/p.png' });
  assert.deepEqual(await ask(page, 'pickImage', fedo.path('docs/d.md')), { relative: 'assets/p.png' });
  assert.match((await ask(page, 'pickImage', fedo.path('docs/d.md'))).relative, /^assets\/p-\d+\.png$/);
  await answerPickers(fedo, null);
  assert.deepEqual([await ask(page, 'openDialog'), await ask(page, 'openFolderDialog'), await ask(page, 'saveDialog', 'x.md'), await ask(page, 'pickImage', null)], [[], null, null, null]);
  assert.deepEqual([await ask(page, 'exportHTML', '<p>', 'x.html'), await ask(page, 'exportPDF', '<p>', 'x.pdf', null, 'pages')], [null, null]);
}));

test('pictures go beside their document, and into Fedo’s own folder without one', withFedo({ files: { 'a.md': 'text\n', 'docs/assets/one.png': 'one', 'docs/lake.png': 'lake' } }, async (fedo) => {
  const { page } = fedo;
  const save = (doc, name) => page.evaluate(([path, file, bytes]) => window.api.saveImage(path, file, new Uint8Array(bytes)), [doc, name, DOT]);
  const { relative } = await save(fedo.path('docs/d.md'), 'my photo.PNG');
  assert.match(relative, /^assets\/my-photo-.+\.png$/);
  assert.deepEqual([...readFileSync(fedo.path(`docs/${relative}`))], DOT);
  const { absolute } = await save(null, 'paste.png');
  assert.ok(absolute.startsWith(join(fedo.profile, 'images')), absolute);
  assert.deepEqual(await page.evaluate(async (path) => [...await window.api.readImage(path)], absolute), DOT);

  const { content, left } = await ask(page, 'settleImages', fedo.path('docs/d.md'), `![x](<${absolute}>)\n`);
  assert.match(content, /\(<?assets\//);
  assert.equal(left, 0);

  const edit = (path) => page.evaluate(([file, bytes]) => window.api.saveEditedImage(file, 'png', new Uint8Array(bytes)), [path, DOT]);
  assert.equal((await edit(fedo.path('docs/lake.png'))).name, 'lake-edited.png');
  assert.equal((await edit(fedo.path('docs/lake-edited.png'))).name, 'lake-edited-2.png');

  assert.deepEqual(await ask(page, 'copyRelative', fedo.path('docs'), fedo.path('copy'), ['assets/one.png', 'assets/none.png', '../a.md']), { copied: 1, missing: ['assets/none.png'] });
  assert.equal(fedo.read('copy/assets/one.png'), 'one');
  assert.equal(existsSync(fedo.path('copy/a.md')), false);
}));

test('a zip holds the document with its pictures, without the ones that are gone', withFedo({ files: { 'a.md': 'text\n', 'p.png': 'picture', 'once.png': 'once' } }, async (fedo) => {
  const entries = [{ name: 'd.md', text: 'سلام' }, { name: 'assets\\p.png', path: fedo.path('p.png') }, { name: 'assets/once.png', path: fedo.path('once.png'), remove: true }, { name: 'none.png', path: fedo.path('none.png') }, { name: '../out.md', text: 'no' }];
  const answer = await ask(fedo.page, 'makeZip', fedo.path('d.zip'), entries);
  const { strFromU8, unzipSync } = await import('fflate');
  const files = unzipSync(new Uint8Array(readFileSync(fedo.path('d.zip'))));
  assert.deepEqual(Object.fromEntries(Object.entries(files).map(([name, bytes]) => [name, strFromU8(bytes)])), { 'd.md': 'سلام', 'assets/p.png': 'picture', 'assets/once.png': 'once' });
  assert.equal(answer.ok, true);
  assert.ok(await until(() => !existsSync(fedo.path('once.png'))));
  assert.equal(existsSync(fedo.path('p.png')), true);
}));

test('HTML and both kinds of PDF are written where they were asked', withFedo({ files: { 'a.md': 'text\n' } }, async (fedo) => {
  const html = `<!doctype html><style>@page{margin:0}</style><body>${'<p style="height:400px">text</p>'.repeat(6)}</body>`;
  const pagesOf = (name) => readFileSync(fedo.path(name)).toString('latin1').match(/\/Type\s*\/Page[^s]/g).length;
  assert.equal(await ask(fedo.page, 'exportHTML', html, '', fedo.path('out.html')), fedo.path('out.html'));
  assert.equal(fedo.read('out.html'), html);
  assert.equal(await ask(fedo.page, 'exportPDF', html, '', fedo.dir, 'pages', fedo.path('pages.pdf')), fedo.path('pages.pdf'));
  assert.equal(await ask(fedo.page, 'exportPDF', html, '', fedo.dir, 'continuous', fedo.path('long.pdf')), fedo.path('long.pdf'));
  assert.ok(pagesOf('pages.pdf') > 1);
  assert.equal(pagesOf('long.pdf'), 1);
  assert.ok(await until(() => !readdirSync(fedo.dir).some((name) => name.startsWith('.fedo-print'))), 'the page it was printed from is gone');
}));

test('themes of one’s own are found', withFedo({ files: { 'a.md': 'text\n', 'profile/themes/mine.css': 'body{}', 'profile/themes/note.txt': 'x' } }, async (fedo) => {
  assert.deepEqual(await ask(fedo.page, 'customThemes'), [{ id: 'custom:mine.css', name: 'mine', css: 'body{}' }]);
  const info = await ask(fedo.page, 'info');
  assert.deepEqual([info.userData, info.platform], [fedo.profile, process.platform]);
}));

test('a tab goes to a window of its own and back to the main one', withFedo({ files: { 'a.md': 'first\n', 'b.md': 'second\n' } }, async (fedo) => {
  const opens = fedo.app.waitForEvent('window');
  const tabs = [{ path: fedo.path('b.md') }];
  await ask(fedo.page, 'detach', tabs, { x: 300, y: 200, alwaysOnTop: true });
  const other = await opens;
  await other.waitForFunction(() => window.__nvReady, null, { timeout: 20000 });
  assert.deepEqual(await ask(other, 'winInfo'), { role: 'extra', alwaysOnTop: true, count: 2 });
  assert.deepEqual(await ask(fedo.page, 'winInfo'), { role: 'main', alwaysOnTop: false, count: 2 });
  assert.deepEqual(await fedo.app.evaluate(({ BrowserWindow }) => { const { width, height } = BrowserWindow.getAllWindows().find((w) => w.isAlwaysOnTop()).getBounds(); return [width, height]; }), [640, 520]);
  assert.equal(await ask(other, 'setOnTop', false), false);
  assert.equal(await ask(fedo.page, 'toMain', tabs), false, 'the main window has nowhere to send it');
  await fedo.page.evaluate(() => { window.got = []; window.api.onReceiveTab((...args) => window.got.push(args)); });
  assert.equal(await ask(other, 'leaveTabs', []), true);
  assert.deepEqual(await fedo.page.evaluate(() => window.got), [[[], null]]);
  assert.equal(await ask(other, 'sendTo', 999, []), false);
}));

test('closing the main window makes the other one main, and only that one comes back', async () => {
  const fedo = await Fedo.start({ files: { 'a.md': 'first\n', 'b.md': 'second\n' }, open: ['a.md'] });
  let again;
  try {
    const other = await secondWindow(fedo);
    await fedo.app.evaluate(({ BrowserWindow }, path) => {
      const win = BrowserWindow.getAllWindows().sort((a, b) => b.id - a.id)[0];
      win.setBounds({ x: 60, y: 50, width: 700, height: 500 });
      win.webContents.send('open-path', path);
    }, fedo.path('b.md'));
    await until(() => session(fedo).windows.length === 2 && session(fedo).windows[1].tabs.some((tab) => tab.path === fedo.path('b.md')));
    await fedo.app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows().sort((a, b) => a.id - b.id)[0].close(); });
    await until(async () => await windowCount(fedo) === 1);
    assert.equal((await ask(other, 'winInfo')).role, 'main');
    const saved = await until(() => session(fedo).windows, (windows) => windows.length === 1 && windows[0].main && windows[0].bounds.width === 700);
    assert.deepEqual(saved.map(({ main, bounds }) => [main, bounds.width, bounds.height]), [[true, 700, 500]]);
    await fedo.quit({ keep: true });
    again = await Fedo.start({ profile: fedo.profile, folder: fedo.dir });
    assert.ok((await again.tabs()).some((tab) => tab.name === 'b.md'));
    assert.deepEqual(await again.app.evaluate(({ BrowserWindow }) => { const { width, height } = BrowserWindow.getAllWindows()[0].getBounds(); return [width, height]; }), [700, 500]);
  } finally { await (again ?? fedo).quit(); }
});

test('Ctrl+Shift+T brings a closed window back with its tabs', withFedo({ files: { 'a.md': 'first\n', 'b.md': 'second\n' }, open: ['a.md'] }, async (fedo) => {
  await secondWindow(fedo);
  await fedo.app.evaluate(({ BrowserWindow }, path) => { BrowserWindow.getAllWindows().sort((a, b) => b.id - a.id)[0].webContents.send('open-path', path); }, fedo.path('b.md'));
  await wait(900);
  await fedo.app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows().sort((a, b) => b.id - a.id)[0].close(); });
  await until(async () => await windowCount(fedo) === 1);
  const opens = fedo.app.waitForEvent('window');
  await ask(fedo.page, 'reopenClosed');
  const back = await opens;
  await back.waitForFunction(() => window.__nvReady, null, { timeout: 20000 });
  assert.ok(await until(() => back.evaluate(() => [...document.querySelectorAll('.tab .t-title')].some((title) => title.textContent.trim() === 'b.md'))));
  assert.equal(await windowCount(fedo), 2);
}));

test('a second start opens its file in the window that is there', withFedo({ files: { 'a.md': 'first\n', 'b.md': 'second\n' }, open: ['a.md'] }, async (fedo) => {
  await fedo.app.evaluate(({ app }, path) => { app.emit('second-instance', {}, [...process.argv.slice(0, 2), path, '--flag'], process.cwd()); }, fedo.path('b.md'));
  assert.ok(await until(async () => (await fedo.tabs()).some((tab) => tab.name === 'b.md' && tab.active)));
}));
