// Themes of one's own: .css files in Fedo's themes folder.
const fsp = require('fs').promises;
const path = require('path');

/** @param {{ ipcMain: Electron.IpcMain, shell: Electron.Shell, folder: () => string }} parts */
function setupCustomThemes({ ipcMain, shell, folder }) {
  ipcMain.handle('themes:custom', async () => {
    const out = [];
    try {
      for (const f of await fsp.readdir(folder())) {
        if (f.endsWith('.css')) out.push({ id: 'custom:' + f, name: path.basename(f, '.css'), css: await fsp.readFile(path.join(folder(), f), 'utf8') });
      }
    } catch {}
    return out;
  });
  ipcMain.handle('themes:open-folder', () => shell.openPath(folder()));
}

module.exports = { setupCustomThemes };
