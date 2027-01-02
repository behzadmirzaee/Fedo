// Tabs that go from one window to another by a menu, or because their window closes. Dragging them is tab-drag.js.

/**
 * @param {{
 *   ipcMain: Electron.IpcMain, list: import('./window-list').WindowList, createWindow: import('./new-window').CreateWindow, isQuitting: () => boolean,
 * }} parts
 */
function setupWindowTabs({ ipcMain, list, createWindow, isQuitting }) {
  const { windowOf, windows } = list;
  ipcMain.handle('win:new', () => { createWindow(); });
  // move a tab into its own window (optionally always on top), placed where the tab was dropped
  ipcMain.handle('win:detach', (_e, /** @type {import('./window-list').TabPayload[]} */ payload, /** @type {{ x?: number, y?: number, alwaysOnTop?: boolean }} */ opts = {}) => {
    const { screen } = require('electron');
    const pt = opts.x != null ? { x: Math.round(opts.x), y: Math.round(opts.y) } : screen.getCursorScreenPoint();
    const width = opts.alwaysOnTop ? 640 : 900;
    const height = opts.alwaysOnTop ? 520 : 680;
    const area = screen.getDisplayNearestPoint(pt).workArea;
    const x = Math.min(Math.max(area.x, pt.x - Math.round(width / 2)), area.x + area.width - width);
    const y = Math.min(Math.max(area.y, pt.y - 20), area.y + area.height - height);
    createWindow({ payload, alwaysOnTop: !!opts.alwaysOnTop, x, y, width, height });
    return true;
  });
  // send a tab back to the main window
  ipcMain.handle('win:to-main', (e, /** @type {import('./window-list').TabPayload[]} */ payload) => {
    const main = list.main();
    const src = windowOf(e);
    if (!main || (src && main.win.id === src.id)) return false;
    main.win.webContents.send('receive-tab', payload);
    main.win.focus();
    return true;
  });
  // a window closed while others stay open does not come back next time: its unsaved documents move to one that stays
  ipcMain.handle('win:leave-tabs', (e, /** @type {import('./window-list').TabPayload[]} */ payload) => {
    const src = windowOf(e);
    if (isQuitting() || !src) return false;
    const heir = list.isMain(src.id) ? [...windows.values()].find(({ win }) => win.id !== src.id) : list.main();
    if (!heir || heir.win.isDestroyed()) return false;
    heir.win.webContents.send('receive-tab', payload, null);
    return true;
  });
  // hand tabs to a given window (a dragged window dropped on its tab bar); `at` is the drop point in that window
  ipcMain.handle('win:send-to', (_e, /** @type {number} */ targetId, /** @type {import('./window-list').TabPayload[]} */ payload, /** @type {Electron.Point | null} */ at) => {
    const target = windows.get(targetId);
    if (!target) return false;
    target.win.webContents.send('receive-tab', payload, at || null);
    target.win.focus();
    return true;
  });
}

module.exports = { setupWindowTabs };
