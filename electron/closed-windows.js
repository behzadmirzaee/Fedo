// Closing a window, and Ctrl+Shift+T: closed tabs and windows come back.
const { setupClosed } = require('./closed');
const { placeFor } = require('./window-place');

const GIVE_BACK_MS = 5000;

/**
 * @typedef {{ session: import('./window-session').WindowSession, tab?: import('./closed').ClosedTab }} Left what a closing window had; `tab`: closing it closed the window
 * @param {{
 *   ipcMain: Electron.IpcMain, list: import('./window-list').WindowList, session: ReturnType<typeof import('./window-session').setupWindowSession>,
 *   createWindow: import('./new-window').CreateWindow, read: () => Promise<unknown>, write: (items: unknown) => Promise<void>,
 * }} parts
 */
function setupClosedWindows({ ipcMain, list, session, createWindow, read, write }) {
  const { windowOf, stateOf, windows } = list;
  const closed = setupClosed({ read, write, changed: () => { list.broadcast('closed-state', closed.state()); } });
  ipcMain.handle('win:close-now', async (e, /** @type {Left | null} */ left) => {
    const w = windowOf(e);
    const st = stateOf(w);
    if (!w || !st) return;
    // the last window comes back by itself next time, so of that one only a tab closed by hand is remembered
    if (left && !session.isQuitting() && windows.size > 1) await closed.push({ kind: 'window', win: w.id, entry: { ...left.session, ...session.geometry(w.id) }, last: left.tab || null });
    else if (left && left.tab) await closed.push({ kind: 'tab', win: w.id, tab: left.tab });
    st.forceClose = true;
    if (!w.isDestroyed()) w.close();
  });

  /** each request and what to do once it is answered @type {Map<number, () => void>} */
  const givingBack = new Map();
  let giveBackSeq = 0;
  /** the other windows return these unsaved documents: each writes them to their drafts and lets their tabs go @param {string[]} drafts */
  function askBack(drafts) {
    if (!drafts.length) return Promise.resolve();
    return Promise.all([...windows.values()].filter((st) => st.booted && !st.win.isDestroyed()).map(({ win }) => new Promise((/** @type {(done?: undefined) => void} */ resolve) => {
      const request = ++giveBackSeq;
      const done = () => { givingBack.delete(request); resolve(); };
      givingBack.set(request, done);
      setTimeout(done, GIVE_BACK_MS); // a window that closes or hangs must not block the others
      win.webContents.send('give-back', request, drafts);
    })));
  }
  /** @param {import('./closed').WindowItem} item */
  async function reopenWindow({ win: before, entry, last }) {
    const drafts = entry.tabs.flatMap((t) => t.draft || []);
    await askBack(drafts);
    closed.forget(drafts);
    const w = createWindow({ payload: { restore: entry, reopened: { last } }, alwaysOnTop: !!entry.alwaysOnTop, maximize: !!entry.maximized, ...placeFor(entry) });
    closed.moveTo(before, w.id);
  }
  /** @type {Promise<void>} */
  let reopening = Promise.resolve();
  ipcMain.handle('win:gave-back', (_e, /** @type {number} */ request) => { givingBack.get(request)?.(); });
  ipcMain.handle('closed:tab', (e, /** @type {import('./closed').ClosedTab} */ tab) => closed.push({ kind: 'tab', win: windowOf(e)?.id ?? null, tab }));
  ipcMain.handle('closed:forget', (_e, /** @type {string[]} */ drafts) => closed.forget(drafts));
  ipcMain.handle('closed:reopen', (e) => {
    const asker = windowOf(e);
    reopening = reopening.then(async () => {
      const item = closed.take();
      if (!item) return;
      if (item.kind === 'window') { await reopenWindow(item); return; }
      // a tab goes back to the window it was closed in, while that window is open
      const home = (item.win !== null && windows.get(item.win)?.win) || asker;
      if (!home || home.isDestroyed()) return;
      home.webContents.send('reopen-tab', item.tab);
      if (home !== asker) { if (home.isMinimized()) home.restore(); home.focus(); }
    }).catch((err) => console.error('reopen', err));
    return reopening;
  });
  return closed;
}

module.exports = { setupClosedWindows };
