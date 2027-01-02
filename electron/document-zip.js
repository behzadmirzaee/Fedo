// A zip to send a document together with its pictures.
const fsp = require('fs').promises;
const { messageOf } = require('./error-message');

/**
 * @typedef {{ name: string, text?: string, path?: string, remove?: boolean }} Entry `remove`: the file goes once it is in the zip
 * @param {{ ipcMain: Electron.IpcMain }} parts
 */
function setupDocumentZip({ ipcMain }) {
  ipcMain.handle('file:make-zip', async (_e, /** @type {string} */ out, /** @type {Entry[]} */ entries) => {
    const { zipSync, strToU8 } = require('fflate');
    /** @type {import('fflate').Zippable} */
  const files = {};
    const done = [];
    try {
      for (const en of entries || []) {
        const name = String(en.name || '').replace(/\\/g, '/').replace(/^\/+/, '');
        if (!name || name.includes('..')) continue;
        if (typeof en.text === 'string') files[name] = [strToU8(en.text), { level: 6 }];
        else if (en.path) {
          try {
            files[name] = [new Uint8Array(await fsp.readFile(en.path)), { level: 0 }]; // pictures are compressed already
            if (en.remove) done.push(en.path);
          } catch { /* a picture that vanished: the zip is made without it */ }
        }
      }
      const buf = zipSync(files);
      await fsp.writeFile(out, buf);
      return { ok: true, size: buf.length };
    } catch (err) {
      return { ok: false, error: messageOf(err) };
    } finally {
      for (const p of done) fsp.unlink(p).catch(() => {});
    }
  });
}

module.exports = { setupDocumentZip };
