// Pictures on the disk: chosen, pasted or edited ones, kept next to their document in ./assets.
const fs = require('fs');
const path = require('path');

const fsp = fs.promises;

/**
 * @param {{
 *   ipcMain: Electron.IpcMain, net: Electron.Net, windowOf: import('./window-list').WindowOf, isEnglish: () => Promise<boolean>,
 *   pickers: ReturnType<typeof import('./file-pickers').setupFilePickers>, images: () => string,
 * }} parts `images`: the folder for pictures of documents that have no file yet
 */
function setupPictureFiles({ ipcMain, net, windowOf, isEnglish, pickers, images }) {
  ipcMain.handle('file:pick-image', async (e, /** @type {string | null} */ docPath) => {
    const en = await isEnglish();
    const r = await pickers.open(windowOf(e), { properties: ['openFile'], filters: [{ name: en ? 'Images' : 'تصویر', extensions: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'avif'] }] });
    if (r.canceled) return null;
    const src = r.filePaths[0];
    if (!docPath) return { absolute: src };
    const docDir = path.dirname(docPath);
    const rel = path.relative(docDir, src);
    // images already near the document are referenced in place; others are copied into ./assets
    if (!rel.startsWith('..') && !path.isAbsolute(rel)) return { relative: rel.split(path.sep).join('/') };
    const dir = path.join(docDir, 'assets');
    await fsp.mkdir(dir, { recursive: true });
    let name = path.basename(src);
    if (fs.existsSync(path.join(dir, name))) name = `${path.basename(name, path.extname(name))}-${Date.now()}${path.extname(name)}`;
    await fsp.copyFile(src, path.join(dir, name));
    return { relative: `assets/${name}` };
  });

  ipcMain.handle('file:save-image', async (_e, /** @type {string | null} */ docPath, /** @type {string} */ name, /** @type {Uint8Array} */ bytes) => {
    const ext = (path.extname(name) || '.png').toLowerCase();
    const base = path.basename(name, path.extname(name)).replace(/[^\w؀-ۿ-]+/g, '-').slice(0, 40) || 'image';
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const fileName = `${base}-${stamp}${ext}`;
    if (docPath) {
      const dir = path.join(path.dirname(docPath), 'assets');
      await fsp.mkdir(dir, { recursive: true });
      await fsp.writeFile(path.join(dir, fileName), Buffer.from(bytes));
      return { relative: `assets/${fileName}` };
    }
    const dir = images();
    await fsp.mkdir(dir, { recursive: true });
    const abs = path.join(dir, fileName);
    await fsp.writeFile(abs, Buffer.from(bytes));
    return { absolute: abs };
  });

  // image editor: read an image, save the edited copy next to the original, fetch a web image
  ipcMain.handle('image:read', async (_e, /** @type {string} */ p) => new Uint8Array(await fsp.readFile(p)));
  ipcMain.handle('image:save-edited', async (_e, /** @type {string} */ original, /** @type {string} */ ext, /** @type {Uint8Array} */ bytes) => {
    const dir = path.dirname(original);
    // editing an edited copy again gives lake-edited-2, not lake-edited-edited
    const stem = path.basename(original, path.extname(original)).replace(/-edited(-\d+)?$/, '');
    const dot = '.' + String(ext || 'png').replace(/^\./, '').toLowerCase();
    let name = `${stem}-edited${dot}`;
    for (let i = 2; fs.existsSync(path.join(dir, name)); i++) name = `${stem}-edited-${i}${dot}`;
    await fsp.writeFile(path.join(dir, name), Buffer.from(bytes));
    return { name, absolute: path.join(dir, name) };
  });
  ipcMain.handle('image:fetch', async (_e, /** @type {string} */ url) => {
    const r = await net.fetch(url);
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return { bytes: new Uint8Array(await r.arrayBuffer()), type: r.headers.get('content-type') || '' };
  });
}

module.exports = { setupPictureFiles };
