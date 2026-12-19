// Windows keeps a window's taskbar button on the monitor where the button was made, when the window
// is moved by code (a torn-off tab following the pointer) or shown after being placed while hidden.
// Dropping the button and adding it back makes Windows put it on the window's current monitor (#84).
const { screen } = require('electron');

const SETTLE_MS = 250;

/** @param {import('electron').BrowserWindow} win */
function displayOf(win) {
  return screen.getDisplayMatching(win.getBounds()).id;
}

/** @param {import('electron').BrowserWindow} win */
function reRegister(win) {
  win.setSkipTaskbar(true);
  win.setSkipTaskbar(false);
}

/**
 * Keeps the window's taskbar button on the monitor the window is on. Windows only.
 * @param {import('electron').BrowserWindow} win
 */
function followDisplay(win) {
  if (process.platform !== 'win32') return;
  // a new button starts out on the main monitor; one shown elsewhere is moved at once
  let shownOn = screen.getPrimaryDisplay().id;
  /** @type {NodeJS.Timeout | undefined} */
  let timer;
  const sync = () => {
    if (win.isDestroyed() || !win.isVisible() || win.isMinimized()) return;
    const id = displayOf(win);
    if (id === shownOn) return;
    shownOn = id;
    reRegister(win);
  };
  const soon = () => { clearTimeout(timer); timer = setTimeout(sync, SETTLE_MS); };
  win.on('show', soon);
  win.on('move', soon);
  win.on('maximize', soon);
  win.on('unmaximize', soon);
  win.on('restore', soon);
  win.on('closed', () => clearTimeout(timer));
}

module.exports = { followDisplay };
