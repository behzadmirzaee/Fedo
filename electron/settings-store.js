// The settings of all windows. A window sends only what it changed, so it cannot bring back what another window has
// changed since, and every other window hears of it.

/** settings that are collections: windows add and remove entries, and each entry stays on its own. `most`: how many are kept */
const MAPS = { positions: 100, blockWidths: 100, saveMemory: 100, draftMeta: Infinity };

/** @typedef {Record<string, unknown>} Settings */
/** @typedef {{ put: [string, unknown][], drop: string[] }} Entries */
/**
 * `fill`: for settings that are not there yet; `set`: changed ones; `entries`: changed parts of collections.
 * @typedef {{ fill?: Settings, set?: Settings, entries?: Record<string, Entries> }} Change
 */

/** @param {string} path */
const samePlace = (path) => path.replace(/\\/g, '/').toLowerCase();

/** @param {string} key @param {unknown} value @param {Entries} entries */
function withEntries(key, value, { put, drop }) {
  const touched = new Set([...drop, ...put.map(([id]) => id)]);
  if (key === 'recent') {
    /** @type {{ path: string, time: number }[]} */
    const files = Array.isArray(value) ? value.filter((file) => file && !touched.has(samePlace(file.path))) : [];
    const added = /** @type {{ path: string, time: number }[]} */ (put.map(([, file]) => file));
    return [...added, ...files].sort((a, b) => b.time - a.time).slice(0, 10);
  }
  if (key === 'locked') return [...(Array.isArray(value) ? value : []).filter((id) => !touched.has(id)), ...put.map(([id]) => id)].slice(-500);
  const kept = Object.entries(value && typeof value === 'object' ? value : {}).filter(([id]) => !touched.has(id));
  return Object.fromEntries([...kept, ...put].slice(-(MAPS[/** @type {keyof typeof MAPS} */ (key)] ?? Infinity)));
}

/**
 * @param {Settings} now
 * @param {Change} change
 * @returns {{ next: Settings, changed: string[] }}
 */
function merge(now, { fill = {}, set = {}, entries = {} }) {
  /** @type {Settings} */
  const next = { ...fill, ...now, ...set };
  for (const [key, part] of Object.entries(entries)) next[key] = withEntries(key, now[key], part);
  const changed = Object.keys(next).filter((key) => JSON.stringify(next[key]) !== JSON.stringify(now[key]));
  return { next, changed };
}

/**
 * @param {{
 *   ipcMain: import('electron').IpcMain, windows: () => import('electron').BrowserWindow[],
 *   read: (otherwise: Settings) => Promise<Settings>, write: (settings: Settings) => Promise<void>,
 * }} parts
 */
function setupSettings({ ipcMain, windows, read, write }) {
  /** @type {Settings} */
  let latest = {}; // when the file cannot be read, nothing is lost
  /** @type {Promise<unknown>} */
  let work = Promise.resolve();
  ipcMain.handle('settings:get', () => read(latest));
  ipcMain.handle('settings:change', (e, /** @type {Change} */ change) => {
    const run = async () => {
      const { next, changed } = merge(await read(latest), change);
      if (!changed.length) return;
      latest = next;
      await write(next);
      const news = Object.fromEntries(changed.map((key) => [key, next[key]]));
      for (const window of windows()) if (!window.isDestroyed() && window.webContents !== e.sender) window.webContents.send('settings-changed', news);
    };
    const done = work.then(run);
    work = done.catch(() => {});
    return done;
  });
}

module.exports = { merge, setupSettings };
