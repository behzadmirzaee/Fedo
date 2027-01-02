// The logo the person chose, on the app while it runs: on every window, or in the Dock of macOS, whose windows have none.
const { app, nativeImage } = require('electron');
const fs = require('fs');
const path = require('path');

const BUILD_DIR = path.join(__dirname, '..', 'build');
const DEFAULT_LOGO = '08';

/** @param {string} id */
function logoPath(id) {
  const p = path.join(BUILD_DIR, 'logos', `${String(id || DEFAULT_LOGO).replace(/[^\w-]/g, '')}.png`);
  return fs.existsSync(p) ? p : path.join(BUILD_DIR, 'icon.png');
}

/** the chosen one, read at once: a window needs it while it is made @param {string} settingsFile @returns {string} */
function savedLogo(settingsFile) {
  try { return JSON.parse(fs.readFileSync(settingsFile, 'utf8')).logo || DEFAULT_LOGO; } catch { return DEFAULT_LOGO; }
}

/**
 * @param {string} id
 * @param {import('electron').BrowserWindow[]} windows
 */
function showLogo(id, windows) {
  const image = nativeImage.createFromPath(logoPath(id));
  if (process.platform === 'darwin') app.dock?.setIcon(image);
  else for (const win of windows) win.setIcon(image);
}

module.exports = { DEFAULT_LOGO, logoPath, savedLogo, showLogo };
