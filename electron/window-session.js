// The session: every window's tabs, groups, place and size. All windows come back next time,
// except one the user closed by hand while others stayed open.
const { placeFor } = require('./window-place');

/** a quit that a window cancelled ("انصراف" in the save dialog) does not leave the app thinking it is quitting */
const QUITS_WITHIN = 20000;
const SOON = 600;

/**
 * @typedef {{ draft?: string, [key: string]: unknown }} SavedTab
 * @typedef {{
 *   tabs: SavedTab[], active?: string | null, groups?: unknown[], split?: unknown,
 *   main?: boolean, bounds?: Electron.Rectangle, maximized?: boolean, alwaysOnTop?: boolean,
 * }} WindowSession
 * @typedef {{ windows?: WindowSession[], tabs?: SavedTab[] }} Saved `tabs` alone: the session of 2.7 and earlier, one window
 */

/** the unsaved documents among these tabs @param {WindowSession[]} entries */
const draftsOf = (entries) => entries.flatMap(({ tabs }) => tabs.flatMap((tab) => tab.draft || []));

/**
 * @param {{
 *   ipcMain: Electron.IpcMain, list: import('./window-list').WindowList,
 *   read: () => Promise<Saved | null>, write: (session: { v: 2, windows: WindowSession[] }) => Promise<void>,
 * }} parts
 */
function setupWindowSession({ ipcMain, list, read, write }) {
  /** @type {Map<number, WindowSession>} */
  const sessions = new Map();
  let quitting = false;
  /** @type {NodeJS.Timeout | undefined} */
  let quitTimer;
  /** @type {NodeJS.Timeout | undefined} */
  let saveTimer;
  /** @type {Promise<void>} */
  let writing = Promise.resolve();

  function markQuitting() {
    quitting = true;
    clearTimeout(quitTimer);
    quitTimer = setTimeout(() => { quitting = false; }, QUITS_WITHIN);
  }
  /** @param {number} id */
  function geometry(id) {
    const st = list.windows.get(id);
    if (!st || st.win.isDestroyed()) return null;
    const w = st.win;
    return { main: st.role === 'main', bounds: w.getNormalBounds(), maximized: w.isMaximized(), alwaysOnTop: w.isAlwaysOnTop() };
  }
  function save() {
    clearTimeout(saveTimer);
    /** @type {WindowSession[]} */
    const all = [];
    for (const [id, data] of sessions) {
      const g = geometry(id);
      if (g) Object.assign(data, g); // a window that already closed keeps what it had last
      all.push(data);
    }
    all.sort((a, b) => (b.main ? 1 : 0) - (a.main ? 1 : 0));
    writing = writing.then(() => write({ v: 2, windows: all })).catch(() => {});
    return writing;
  }

  ipcMain.handle('session:get', () => read());
  ipcMain.handle('session:set', (e, /** @type {WindowSession | null} */ s) => {
    const w = list.windowOf(e);
    if (!w || !s) return undefined;
    sessions.set(w.id, { tabs: s.tabs || [], active: s.active || null, groups: s.groups || [], split: s.split || null });
    return save();
  });

  return {
    markQuitting,
    isQuitting: () => quitting,
    geometry,
    /** the window moved or changed size @param {number} id */
    moved(id) {
      if (!sessions.has(id)) return;
      clearTimeout(saveTimer);
      saveTimer = setTimeout(() => { void save(); }, SOON);
    },
    /** it is not brought back next time @param {number} id */
    forget(id) { if (sessions.delete(id)) void save(); },
    /** what a page that was loaded again had, and the unsaved documents the other windows take care of @param {number} id */
    ownOf(id) {
      const own = sessions.get(id);
      return own && { own, claimed: draftsOf([...sessions].filter(([other]) => other !== id).map(([, data]) => data)) };
    },
  };
}

/**
 * Opens the windows of last time, or a new one.
 * @param {{ saved: Saved | null, createWindow: import('./new-window').CreateWindow }} parts
 */
function restoreWindows({ saved, createWindow }) {
  const all = !saved ? [] : Array.isArray(saved.windows) ? saved.windows : saved.tabs ? [{ tabs: saved.tabs, ...saved, main: true }] : [];
  const kept = all.filter((e) => e && Array.isArray(e.tabs) && e.tabs.length);
  const main = kept.find((e) => e.main) || kept[0];
  if (!main) { createWindow(); return; }
  const others = kept.filter((e) => e !== main);
  /** @param {WindowSession} e @param {import('./window-list').Payload} payload */
  const open = (e, payload) => createWindow({ payload, alwaysOnTop: !!e.alwaysOnTop, maximize: !!e.maximized, ...placeFor(e) });
  // unsaved documents another window will take back; the main window takes the rest
  const mainWin = open(main, { restore: main, claimed: draftsOf(others) });
  for (const e of others) open(e, { restore: e });
  if (others.length) mainWin.once('show', () => setTimeout(() => !mainWin.isDestroyed() && mainWin.focus(), 300));
}

module.exports = { restoreWindows, setupWindowSession };
