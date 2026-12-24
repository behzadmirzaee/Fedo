// The creator's photo on the «About» page: the one on GitHub now. The last one that was fetched stays on disk
// for the times there is no internet (before the first fetch the page shows the photo bundled with the app).
const fs = require('fs');
const path = require('path');

const PHOTO_URL = 'https://avatars.githubusercontent.com/u/325003421?s=192';
const WAIT_MS = 8000;
const MAX_BYTES = 1024 * 1024;

/** @param {{ ipcMain: Electron.IpcMain, net: Electron.Net, folder: () => string }} deps */
function setupCreatorPhoto({ ipcMain, net, folder }) {
  const file = () => path.join(folder(), 'creator-photo');

  /** @returns {Promise<Uint8Array | null>} */
  const saved = async () => {
    try { return new Uint8Array(await fs.promises.readFile(file())); } catch { return null; }
  };

  /** the photo on GitHub, kept for later; null without internet or for an answer that is not a picture
   * @returns {Promise<Uint8Array | null>} */
  const latest = async () => {
    try {
      const res = await net.fetch(PHOTO_URL, { signal: AbortSignal.timeout(WAIT_MS) });
      if (!res.ok || !(res.headers.get('content-type') || '').startsWith('image/')) return null;
      const bytes = new Uint8Array(await res.arrayBuffer());
      if (!bytes.length || bytes.length > MAX_BYTES) return null;
      await fs.promises.writeFile(`${file()}.new`, bytes);
      await fs.promises.rename(`${file()}.new`, file());
      return bytes;
    } catch { return null; }
  };

  ipcMain.handle('about:photo-saved', saved);
  ipcMain.handle('about:photo-latest', latest);
}

module.exports = { setupCreatorPhoto };
