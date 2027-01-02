// Documents on the disk: choosing, reading, writing and renaming them, and the pictures that go along.
const fs = require('fs');
const path = require('path');
const { messageOf } = require('./error-message');
const { openFile } = require('./open-file');
const { picturesOf, settle } = require('./telegram/bundle');
const { readText } = require('./text-file');
const { writeDocument } = require('./write-file');

const fsp = fs.promises;

/** @param {boolean} en */
const mdFilters = (en) => [
  { name: 'Markdown', extensions: ['md', 'markdown', 'mdown', 'mkd', 'txt'] },
  { name: en ? 'All files' : 'همه‌ی فایل‌ها', extensions: ['*'] },
];

/**
 * @param {{
 *   ipcMain: Electron.IpcMain, shell: Electron.Shell, windowOf: import('./window-list').WindowOf, isEnglish: () => Promise<boolean>,
 *   pickers: ReturnType<typeof import('./file-pickers').setupFilePickers>, images: () => string,
 * }} parts `images`: the folder for pictures of documents that have no file yet
 */
function setupDocumentFiles({ ipcMain, shell, windowOf, isEnglish, pickers, images }) {
  ipcMain.handle('file:open-dialog', async (e) => {
    const r = await pickers.open(windowOf(e), { properties: ['openFile', 'multiSelections'], filters: mdFilters(await isEnglish()) });
    return r.canceled ? [] : r.filePaths;
  });
  ipcMain.handle('file:open-folder-dialog', async (e) => {
    const r = await pickers.open(windowOf(e), { properties: ['openDirectory'] });
    return r.canceled ? null : r.filePaths[0];
  });
  ipcMain.handle('file:save-dialog', async (e, /** @type {string | undefined} */ suggested) => {
    const en = await isEnglish();
    const r = await pickers.save(windowOf(e), { defaultPath: suggested || (en ? 'Untitled.md' : 'بدون عنوان.md'), filters: mdFilters(en) });
    return r.canceled ? null : r.filePath;
  });
  ipcMain.handle('file:read', async (_e, /** @type {string} */ p) => {
    const text = readText(await fsp.readFile(p));
    const st = await fsp.stat(p);
    return { ...text, mtime: st.mtimeMs };
  });
  ipcMain.handle('file:write', async (_e, /** @type {string} */ p, /** @type {string} */ content) => {
    await fsp.mkdir(path.dirname(p), { recursive: true });
    await writeDocument(p, content);
    const st = await fsp.stat(p);
    return { mtime: st.mtimeMs };
  });
  // rename a file in place; refuses to overwrite another file
  ipcMain.handle('file:rename', async (_e, /** @type {string} */ from, /** @type {string} */ to) => {
    try {
      const same = path.resolve(from).toLowerCase() === path.resolve(to).toLowerCase();
      if (!same && fs.existsSync(to)) return { ok: false, exists: true };
      await fsp.rename(from, to);
      return { ok: true };
    } catch (err) { return { ok: false, error: messageOf(err) }; }
  });
  ipcMain.handle('file:stat', async (_e, /** @type {string} */ p) => {
    try { const st = await fsp.stat(p); return { mtime: st.mtimeMs, size: st.size, exists: true }; } catch { return { exists: false }; }
  });
  // paths built in the page mix / and \\ ; Explorer needs them normalised. Reports whether the file is there.
  ipcMain.handle('file:reveal', (_e, /** @type {string} */ p) => {
    const n = path.normalize(String(p || ''));
    if (!n || !fs.existsSync(n)) return false;
    shell.showItemInFolder(n);
    return true;
  });
  ipcMain.handle('file:open-external', (_e, /** @type {string} */ p, /** @type {{ sure?: boolean, from?: string } | undefined} */ options) => openFile(shell, p, options));
  // «save as» into another folder: the document's pictures written as relative paths (assets/x.png)
  // are copied along, or they would point at nothing next to the new file (#39). Existing files are kept.
  ipcMain.handle('file:copy-relative', async (_e, /** @type {string} */ fromDir, /** @type {string} */ toDir, /** @type {string[]} */ rels) => {
    let copied = 0;
    const missing = [];
    const root = path.resolve(toDir);
    for (const rel of rels || []) {
      const src = path.resolve(fromDir, rel), dst = path.resolve(toDir, rel);
      if (!dst.startsWith(root + path.sep)) continue; // never outside the new folder (../ paths)
      try {
        if (fs.existsSync(dst)) continue;
        if (!fs.existsSync(src)) { missing.push(rel); continue; }
        await fsp.mkdir(path.dirname(dst), { recursive: true });
        await fsp.copyFile(src, dst);
        copied++;
      } catch { missing.push(rel); }
    }
    return { copied, missing };
  });
  // a picture pasted before the document had a file waits in Fedo's own folder. On saving it gets a copy in assets/ beside
  // the document, and the text points there. The first one stays: drafts, history and closed tabs may still show it.
  ipcMain.handle('file:settle-images', async (_e, /** @type {string} */ docPath, /** @type {string} */ md) => {
    const store = images();
    const content = await settle(String(md), { images: [], store, folder: path.dirname(docPath) }).catch(() => String(md));
    return { content, left: [...picturesOf(content, null).keys()].filter((file) => path.dirname(file) === store).length };
  });
}

module.exports = { setupDocumentFiles };
