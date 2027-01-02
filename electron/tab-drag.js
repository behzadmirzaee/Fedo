// Dragging a tab out of a window (Chrome-style).
// While the pointer is held, the dragged window follows it. Over another Fedo window's tab bar it is
// offered to that window; released there, its tabs join that window and the dragged one closes.
const path = require('path');
const { TITLEBAR_H } = require('./new-window');

/**
 * @typedef {{
 *   winId: number, offX: number, offY: number, spawned: boolean, payload: import('./window-list').TabPayload[] | null, hoverId: number | null,
 *   accept: boolean, names: string[] | null, faded?: boolean, timer?: NodeJS.Timeout,
 * }} Drag
 * @param {{ ipcMain: Electron.IpcMain, list: import('./window-list').WindowList, createWindow: import('./new-window').CreateWindow }} parts
 */
function setupTabDrag({ ipcMain, list, createWindow }) {
  const { windowOf, windows } = list;
  /** @type {Drag | null} */
  let drag = null;
  /** the one in front wins @param {Electron.Point} pt @param {number} exceptId */
  function windowAt(pt, exceptId) {
    const hit = (/** @type {import('./window-list').WindowState} */ st) => { const b = st.win.getContentBounds(); return pt.x >= b.x && pt.x < b.x + b.width && pt.y >= b.y && pt.y < b.y + b.height; };
    const shown = [...windows.values()].filter((st) => st.win.id !== exceptId && !st.win.isDestroyed() && !st.win.isMinimized() && st.win.isVisible());
    return shown.find((st) => list.isLastFocused(st.win.id) && hit(st)) || shown.find(hit) || null;
  }
  /** @param {number} id @param {Electron.Point | null} p */
  function setHover(id, p) {
    const st = windows.get(id);
    if (st && !st.win.isDestroyed()) st.win.webContents.send('tab-drag-hover', p ? { ...p, names: drag ? drag.names : null } : p);
  }
  /**
   * over another window's tab bar the dragged window gets out of the way, so the tab can be seen landing there
   * @param {Drag} d
   * @param {boolean} hidden
   */
  function fadeDragged(d, hidden) {
    const st = d && windows.get(d.winId);
    if (!st || st.win.isDestroyed() || d.faded === hidden) return;
    d.faded = hidden;
    try { st.win.setOpacity(hidden ? 0 : 1); } catch { /* not supported here */ }
  }
  const nameOf = (/** @type {import('./window-list').TabPayload} */ p) => (p && (p.title || (p.path ? path.basename(p.path) : ''))) || '';
  // The dragged window follows the pointer by itself (the cursor position is polled), because the window
  // that started the drag can lose the pointer as soon as a new window appears. Whichever window then sees the
  // button go up (the new window sits under the pointer) reports the end of the drag.
  /** @param {Drag} d */
  function startDrag(d) {
    stopDrag();
    const { screen } = require('electron');
    drag = d;
    /** @type {Electron.Point | null} */
    let last = null;
    d.timer = setInterval(() => {
      if (drag !== d) return;
      const p = screen.getCursorScreenPoint();
      if (last && last.x === p.x && last.y === p.y) return;
      last = p;
      dragMoveTo(p.x, p.y);
    }, 16);
  }
  function stopDrag() {
    if (drag && drag.timer) clearInterval(drag.timer);
  }
  /** @param {number} sx @param {number} sy */
  function dragMoveTo(sx, sy) {
    if (!drag) return;
    const st = windows.get(drag.winId);
    if (!st || st.win.isDestroyed()) { stopDrag(); drag = null; return; }
    st.win.setPosition(Math.round(sx - drag.offX), Math.round(sy - drag.offY));
    const target = windowAt({ x: sx, y: sy }, drag.winId);
    const id = target ? target.win.id : null;
    if (drag.hoverId && drag.hoverId !== id) { setHover(drag.hoverId, null); drag.accept = false; fadeDragged(drag, false); }
    drag.hoverId = id;
    if (target) { const b = target.win.getContentBounds(); setHover(id, { x: sx - b.x, y: sy - b.y }); }
  }
  ipcMain.handle('tab:drag-detach', (_e, /** @type {import('./window-list').TabPayload[]} */ payload, /** @type {{ x: number, y: number, vertical?: boolean }} */ o) => {
    const { screen } = require('electron');
    const pt = { x: Math.round(o.x), y: Math.round(o.y) };
    const width = 900, height = 680;
    // put the new window's (only) tab under the pointer
    const offX = o.vertical ? 126 : width - 276;
    const offY = o.vertical ? 79 : Math.round(TITLEBAR_H / 2);
    const area = screen.getDisplayNearestPoint(pt).workArea;
    const x = Math.round(pt.x - offX), y = Math.max(area.y, Math.round(pt.y - offY));
    const win = createWindow({ payload, x, y, width, height, inactive: true });
    startDrag({ winId: win.id, offX, offY, spawned: true, payload, hoverId: null, accept: false, names: (payload || []).map(nameOf) });
    return true;
  });
  ipcMain.on('tab:drag-self', (e, /** @type {Electron.Point & { names?: unknown }} */ pt) => {
    const w = windowOf(e);
    if (!w) return;
    let offX = Math.round(pt.x);
    const offY = Math.round(pt.y);
    if (w.isMaximized()) {
      const before = w.getBounds().width;
      w.unmaximize();
      offX = Math.round(offX * (w.getBounds().width / before));
    }
    startDrag({ winId: w.id, offX, offY, spawned: false, payload: null, hoverId: null, accept: false, names: Array.isArray(pt.names) ? pt.names.map(String) : null });
  });
  ipcMain.on('tab:drag-move', (_e, /** @type {number} */ sx, /** @type {number} */ sy) => dragMoveTo(sx, sy));
  ipcMain.on('tab:hover-accept', (e, /** @type {boolean} */ ok) => {
    const w = windowOf(e);
    if (drag && w && w.id === drag.hoverId) { drag.accept = !!ok; fadeDragged(drag, !!ok); }
  });
  ipcMain.on('tab:drag-end', (_e, /** @type {number} */ sx, /** @type {number} */ sy) => {
    const d = drag;
    if (!d) return;
    stopDrag();
    drag = null;
    for (const w of windows.values()) if (!w.win.isDestroyed()) w.win.webContents.send('tab-drag-done');
    if (d.hoverId) setHover(d.hoverId, null);
    const st = windows.get(d.winId);
    if (!st || st.win.isDestroyed()) return;
    const target = d.hoverId && d.accept ? windows.get(d.hoverId) : null;
    if (!target) {
      fadeDragged(d, false);
      if (st.reveal) st.reveal();
      if (!st.win.isVisible()) st.win.show();
      st.win.webContents.setBackgroundThrottling(true);
      st.win.focus();
      st.win.webContents.invalidate();
      return;
    }
    const b = target.win.getContentBounds();
    const at = { x: sx - b.x, y: sy - b.y };
    if (d.spawned && !st.booted) {
      // the new window has not finished opening its tab yet: give the tab straight to the target
      target.win.webContents.send('receive-tab', d.payload, at);
      st.forceClose = true;
      st.win.destroy();
    } else {
      st.win.webContents.send('merge-into', { target: target.win.id, at });
    }
    target.win.focus();
  });
  /** is this window the one being dragged? */
  return { isDragged: (/** @type {number} */ id) => !!(drag && drag.winId === id) };
}

module.exports = { setupTabDrag };
