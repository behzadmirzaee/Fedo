// Every window is a full Fedo window (its own tabs). One of them is the "main" window: it gets
// files opened from Windows.

/**
 * @typedef {{ title?: string, path?: string | null, [key: string]: unknown }} TabPayload a tab on its way to another window
 * @typedef {TabPayload[] | { restore: unknown, claimed?: string[], reopened?: unknown }} Payload what a new window opens with
 * @typedef {{
 *   win: Electron.BrowserWindow, ready: boolean, pending: string[], payload: Payload | null, role: 'main' | 'extra', forceClose: boolean,
 *   reveal?: () => void, booted?: boolean, lost?: boolean,
 * }} WindowState `pending`: files waiting for the page; `lost`: its page could not put its documents away
 * @typedef {(e: { sender: Electron.WebContents }) => Electron.BrowserWindow | null} WindowOf the window a page's request came from
 * @typedef {ReturnType<typeof createWindowList>} WindowList
 */

/** @param {{ BrowserWindow: typeof Electron.BrowserWindow }} parts */
function createWindowList({ BrowserWindow }) {
  /** @type {Map<number, WindowState>} */
  const windows = new Map();
  /** @type {number | null} */
  let mainId = null;
  /** @type {number | null} */
  let lastFocusedId = null;

  /** @type {WindowOf} */
  const windowOf = (e) => BrowserWindow.fromWebContents(e.sender);
  /** @param {number | null} id */
  const byId = (id) => (id === null ? undefined : windows.get(id));

  return {
    windows,
    windowOf,
    /** @param {Electron.BrowserWindow | null} w */
    stateOf: (w) => byId(w ? w.id : null),
    /** the window that gets what comes from outside */
    target() {
      const pick = byId(lastFocusedId) || byId(mainId) || [...windows.values()][0];
      return pick ? pick.win : null;
    },
    main: () => byId(mainId),
    isMain: (/** @type {number} */ id) => id === mainId,
    isLastFocused: (/** @type {number} */ id) => id === lastFocusedId,
    nextRole: () => (mainId === null ? /** @type {const} */ ('main') : /** @type {const} */ ('extra')),
    /** @param {WindowState} state */
    add(state) {
      const { id } = state.win;
      windows.set(id, state);
      if (state.role === 'main') mainId = id;
      lastFocusedId = id;
      state.win.on('focus', () => { lastFocusedId = id; });
    },
    /** @param {number} id */
    remove(id) { windows.delete(id); },
    /** another window takes over from one that is gone @param {number} id */
    handOver(id) {
      if (mainId === id) {
        const next = [...windows.values()][0];
        mainId = next ? next.win.id : null;
        if (next) { next.role = 'main'; next.win.webContents.send('set-role', 'main'); }
      }
      if (lastFocusedId === id) lastFocusedId = mainId;
    },
    /** @param {string} channel @param {unknown[]} args */
    broadcast(channel, ...args) { for (const { win } of windows.values()) if (!win.isDestroyed()) win.webContents.send(channel, ...args); },
  };
}

module.exports = { createWindowList };
