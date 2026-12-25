// Tells the windows when an open file changes on the disk.
const fs = require('fs');

/** one save is several events */
const TOGETHER = 300;
/** a folder that was deleted, or a drive that was unplugged, may come back */
const TRY_AGAIN = { first: 5000, longest: 60000 };

/** @typedef {{ users: Set<number>, watcher: fs.FSWatcher | null, retry: NodeJS.Timeout | undefined, wait: number }} Watched */

/**
 * @param {{ ipcMain: import('electron').IpcMain, changed: (file: string) => void, times?: { first: number, longest: number } }} parts
 */
function setupWatching({ ipcMain, changed, times = TRY_AGAIN }) {
  /** @type {Map<string, Watched>} */
  const files = new Map();
  // one at a time: a drive that does not answer must not take up everything that reads and writes files
  /** @type {Promise<unknown>} */
  let asking = Promise.resolve();
  /** @param {string} file */
  const isThere = (file) => {
    const answer = asking.then(() => fs.promises.stat(file));
    asking = answer.catch(() => {});
    return answer;
  };

  /** @param {string} file @param {Watched} entry */
  function start(file, entry) {
    /** @type {NodeJS.Timeout | undefined} */
    let soon;
    const watcher = fs.watch(file, () => {
      clearTimeout(soon);
      soon = setTimeout(() => { changed(file); }, TOGETHER);
    });
    // without a listener Electron shows its raw «A JavaScript error occurred in the main process» window
    watcher.on('error', () => {
      watcher.close();
      if (entry.watcher !== watcher) return;
      entry.watcher = null;
      later(file, entry);
    });
    entry.watcher = watcher;
  }
  /** @param {string} file @param {Watched} entry */
  function later(file, entry) {
    entry.retry = setTimeout(() => {
      // asked in the background first: watching a drive that does not answer would hold the whole app up
      void isThere(file).then(() => {
        if (files.get(file) !== entry) return;
        start(file, entry);
        entry.wait = times.first;
        changed(file);
      }).catch(() => {
        if (files.get(file) !== entry) return;
        entry.wait = Math.min(times.longest, entry.wait * 2);
        later(file, entry);
      });
    }, entry.wait);
  }
  /** @param {string} file @param {number} user */
  function leave(file, user) {
    const entry = files.get(file);
    if (!entry) return;
    entry.users.delete(user);
    if (entry.users.size) return;
    files.delete(file);
    clearTimeout(entry.retry);
    entry.watcher?.close();
  }

  ipcMain.handle('file:watch', (e, file) => {
    const known = files.get(file);
    if (known) { known.users.add(e.sender.id); return; }
    /** @type {Watched} */
    const entry = { users: new Set([e.sender.id]), watcher: null, retry: undefined, wait: times.first };
    files.set(file, entry);
    try { start(file, entry); } catch { later(file, entry); }
  });
  ipcMain.handle('file:unwatch', (e, file) => { leave(file, e.sender.id); });
  /** the window is gone, and with it everything it watched */
  return { release: (/** @type {number} */ user) => { for (const file of [...files.keys()]) leave(file, user); }, watched: () => [...files.keys()] };
}

module.exports = { setupWatching };
