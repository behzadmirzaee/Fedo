// The logo the person chose, on the app while it runs: on every window, or in the Dock of macOS, whose windows have none.
const { app, nativeImage } = require('electron');

/**
 * @param {string} id
 * @param {(id: string) => string} pathOf
 * @param {import('electron').BrowserWindow[]} windows
 */
function showLogo(id, pathOf, windows) {
  const image = nativeImage.createFromPath(pathOf(id));
  if (process.platform === 'darwin') app.dock?.setIcon(image);
  else for (const win of windows) win.setIcon(image);
}

module.exports = { showLogo };
