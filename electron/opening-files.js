// Files from outside: given at the start, double-clicked later, or dropped on the icon. Every one opens as a tab in an
// existing window. They wait until the page says it is ready, so none get lost at startup.
const fs = require('fs');
const path = require('path');

/** the files named on a command line @param {{ argv: string[], cwd: string, isPackaged: boolean }} start */
function filesFromArgv({ argv, cwd, isPackaged }) {
  return argv
    .slice(isPackaged ? 1 : 2)
    .filter((a) => !a.startsWith('-'))
    .map((a) => path.resolve(cwd, a))
    .filter((p) => {
      try { return fs.statSync(p).isFile(); } catch { return false; }
    });
}

/**
 * @param {{
 *   ipcMain: Electron.IpcMain, app: Electron.App, list: import('./window-list').WindowList,
 *   session: ReturnType<typeof import('./window-session').setupWindowSession>, closedState: () => unknown, isDragged: (id: number) => boolean,
 *   isLeaving: () => boolean,
 * }} parts `isLeaving`: the windows are gone and Fedo only finishes its last upload
 */
function setupOpeningFiles({ ipcMain, app, list, session, closedState, isDragged, isLeaving }) {
  /** @type {string[]} */
  const waiting = [];
  let startupTaken = false;
  const filesOf = (/** @type {string[]} */ argv, cwd = process.cwd()) => filesFromArgv({ argv, cwd, isPackaged: app.isPackaged });

  /** @param {string} p */
  function open(p, w = list.target()) {
    if (!w) { waiting.push(p); return; }
    const st = list.stateOf(w);
    if (st && st.ready) w.webContents.send('open-path', p);
    else if (st) st.pending.push(p);
  }

  app.on('second-instance', (_e, argv, cwd) => {
    const files = filesOf(argv, cwd);
    const w = list.target();
    if (w) {
      if (w.isMinimized()) w.restore();
      w.focus();
      files.forEach((f) => { open(f, w); });
    } else if (isLeaving()) {
      // come back right after, with these files
      app.relaunch({ args: argv.slice(1).map((a) => (a.startsWith('-') ? a : path.resolve(cwd, a))) });
    }
  });
  // macOS "open with"
  app.on('open-file', (e, p) => {
    e.preventDefault();
    open(p);
  });

  ipcMain.handle('app:ready', (e) => {
    const w = list.windowOf(e);
    const st = list.stateOf(w);
    if (!w || !st) return { files: [], role: 'main' };
    // the page was loaded again (another language): its own tabs come back, not those of the other windows
    const before = session.ownOf(w.id);
    if (before && !st.payload && (before.own.tabs.length || st.role === 'main')) st.payload = { restore: before.own, claimed: before.claimed };
    st.ready = true;
    /** @type {string[]} */
    const files = [];
    if (st.role === 'main' && !startupTaken) { files.push(...filesOf(process.argv), ...waiting.splice(0)); startupTaken = true; }
    files.push(...st.pending.splice(0));
    const payload = st.payload; st.payload = null;
    return { files, role: st.role, payload, closed: closedState(), alwaysOnTop: w.isAlwaysOnTop(), dragging: isDragged(w.id) };
  });
}

module.exports = { setupOpeningFiles };
