// Small things a page asks of its own window.
const { TITLEBAR_H } = require('./new-window');

/**
 * @param {{
 *   ipcMain: Electron.IpcMain, BrowserWindow: typeof Electron.BrowserWindow, list: import('./window-list').WindowList, booted: () => void,
 * }} parts `booted`: a page has finished starting
 */
function setupWindowCommands({ ipcMain, BrowserWindow, list, booted }) {
  const { windowOf, stateOf, windows } = list;
  ipcMain.handle('app:set-spellcheck', (e, /** @type {boolean} */ on) => { const w = windowOf(e); if (w) w.webContents.session.setSpellCheckerEnabled(!!on); });
  ipcMain.handle('win:set-titlebar', (e, /** @type {{ color?: string, symbolColor?: string } | null} */ o) => {
    const w = windowOf(e);
    if (!w || !['win32', 'darwin'].includes(process.platform) || !o) return;
    const hex = (/** @type {string | undefined} */ c) => (/^#[0-9a-f]{6}$/i.test(c || '') ? c : null);
    const color = hex(o.color), symbolColor = hex(o.symbolColor);
    if (!color || !symbolColor) return;
    w.setBackgroundColor(color);
    if (process.platform === 'darwin') return; // its round buttons keep their own colours
    try { w.setTitleBarOverlay({ color, symbolColor, height: TITLEBAR_H }); } catch { /* window without an overlay */ }
  });
  ipcMain.handle('win:set-title', (e, /** @type {string} */ t) => { const w = windowOf(e); if (w) w.setTitle(t); });
  ipcMain.handle('win:devtools', (e) => { const w = windowOf(e); w && w.webContents.toggleDevTools(); });
  ipcMain.handle('win:fullscreen', (e) => { const w = windowOf(e); w && w.setFullScreen(!w.isFullScreen()); });
  ipcMain.handle('win:find', (e, /** @type {string} */ text, /** @type {Electron.FindInPageOptions | undefined} */ opts) => { const w = windowOf(e); if (w && text) w.webContents.findInPage(text, opts || {}); });
  ipcMain.handle('win:stop-find', (e) => { const w = windowOf(e); w && w.webContents.stopFindInPage('keepSelection'); });
  ipcMain.handle('win:edit', (e, /** @type {'cut' | 'copy' | 'paste' | 'pastePlain'} */ op) => {
    const w = windowOf(e);
    if (!w) return;
    const wc = w.webContents;
    ({ cut: () => wc.cut(), copy: () => wc.copy(), paste: () => wc.paste(), pastePlain: () => wc.pasteAndMatchStyle() })[op]?.();
  });
  ipcMain.handle('win:zoom', (e, /** @type {number} */ delta) => {
    const w = windowOf(e);
    if (!w) return;
    const wc = w.webContents;
    wc.setZoomLevel(delta === 0 ? 0 : wc.getZoomLevel() + delta);
  });
  ipcMain.handle('win:set-on-top', (e, /** @type {boolean} */ on) => { const w = windowOf(e); if (!w) return false; w.setAlwaysOnTop(!!on, 'floating'); return w.isAlwaysOnTop(); });
  ipcMain.handle('win:info', (e) => { const w = windowOf(e); const st = stateOf(w); return { role: st ? st.role : 'main', alwaysOnTop: w ? w.isAlwaysOnTop() : false, count: windows.size }; });
  ipcMain.handle('win:painted', (e) => { const st = stateOf(windowOf(e)); if (st && st.reveal) st.reveal(); });
  ipcMain.handle('win:booted', (e) => { const st = stateOf(windowOf(e)); if (st) st.booted = true; booted(); });
  ipcMain.handle('app:reload-windows', (e) => {
    for (const w of BrowserWindow.getAllWindows()) {
      if (!w.isDestroyed() && w.webContents !== e.sender) w.webContents.send('ui-lang-changed');
    }
  });
}

module.exports = { setupWindowCommands };
