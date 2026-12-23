// Small WebP copies of pictures, for Telegram only: the pictures themselves are read and never written.
// Only a page can draw and encode, so a hidden window does it, away from the windows people type in.
// Each copy is kept in a cache folder: a picture is converted once, not on every save.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const fsp = fs.promises;
/** the longest side of a copy, in pixels */
const SIDE = 2560;
const QUALITY = 0.8;
/** a change to the numbers above, or to what is kept as it is, makes new copies */
const RECIPE = `1:${SIDE}:${QUALITY}`;
const JOB_TIMEOUT = 60000;
const IDLE = 20000;
const CACHE_LIFE = 30 * 24 * 3600 * 1000;
/** @type {Record<string, string>} */
const TYPES = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.jfif': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.bmp': 'image/bmp', '.avif': 'image/avif' };

/** @typedef {{ bytes: Buffer, ext: string, small: boolean }} Copy `small` is false when the picture goes as it is */

/**
 * A drawing on a canvas is one still frame.
 * @param {Buffer} bytes
 * @param {string} ext
 */
function isAnimated(bytes, ext) {
  if (ext === '.gif') {
    const frame = Buffer.from([0x21, 0xf9, 0x04]);
    return bytes.indexOf(frame, bytes.indexOf(frame) + 1) > 0;
  }
  if (ext === '.webp') return bytes.subarray(0, 64).includes('ANIM');
  return ext === '.png' && bytes.subarray(0, 4096).includes('acTL');
}

/** @param {{ BrowserWindow: typeof Electron.BrowserWindow, folder: () => string }} deps `folder` is where copies are kept */
function createShrinker({ BrowserWindow, folder }) {
  /** @type {Electron.BrowserWindow | null} */
  let bench = null;
  /** @type {Promise<void> | null} */
  let ready = null;
  /** @type {((answer: Uint8Array | null | Error) => void) | null} */
  let finish = null;
  /** @type {NodeJS.Timeout | undefined} */
  let idle;
  let stopped = false;
  /** @type {Promise<unknown>} one picture at a time: a large one takes a lot of memory */
  let line = Promise.resolve();
  /** @type {Map<string, Promise<Copy>>} */
  const running = new Map();

  function closeBench() {
    clearTimeout(idle);
    const win = bench;
    bench = null;
    ready = null;
    finish?.(new Error('closed'));
    if (win && !win.isDestroyed()) win.destroy();
  }

  function openBench() {
    if (bench && ready) return ready;
    const win = new BrowserWindow({ show: false, skipTaskbar: true, focusable: false, webPreferences: { preload: path.join(__dirname, 'shrink-preload.js'), sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false } });
    bench = win;
    win.on('closed', () => { if (bench === win) closeBench(); });
    win.webContents.on('render-process-gone', () => { finish?.(null); if (bench === win) closeBench(); });
    win.webContents.ipc.on('shrunk', (_e, bytes) => finish?.(bytes instanceof Uint8Array ? bytes : null));
    ready = new Promise((resolve) => { win.webContents.ipc.once('shrink-ready', () => resolve()); });
    win.loadURL('about:blank').catch(() => {});
    return ready;
  }

  /**
   * @param {Buffer} bytes
   * @param {string} ext
   * @returns {Promise<Uint8Array | null>} null when the picture is better left as it is
   */
  async function convert(bytes, ext) {
    if (stopped) throw new Error('closed');
    clearTimeout(idle);
    const opened = openBench();
    const answer = new Promise((resolve, reject) => {
      const limit = setTimeout(() => { finish?.(null); closeBench(); }, JOB_TIMEOUT);
      finish = (result) => {
        finish = null;
        clearTimeout(limit);
        if (result instanceof Error) reject(result); else resolve(result);
      };
    });
    void opened.then(() => {
      // a WebP already small enough would only lose quality by going through this again
      bench?.webContents.send('shrink', { bytes: new Uint8Array(bytes), type: TYPES[ext], side: SIDE, quality: QUALITY, onlyAbove: ext === '.webp' });
    });
    try { return await answer; } finally { idle = setTimeout(closeBench, IDLE); }
  }

  /**
   * @param {string} file
   * @param {string} kept the copy's place in the cache, without its ending
   * @returns {Promise<Copy>}
   */
  async function make(file, kept) {
    const ext = path.extname(file).toLowerCase();
    const copy = await fsp.readFile(kept + '.webp').catch(() => null);
    const now = new Date();
    if (copy) { fsp.utimes(kept + '.webp', now, now).catch(() => {}); return { bytes: copy, ext: '.webp', small: true }; }
    const bytes = await fsp.readFile(file);
    const asIs = { bytes, ext, small: false };
    if (!TYPES[ext] || isAnimated(bytes, ext) || fs.existsSync(kept + '.asis')) return asIs;
    const job = line.then(() => convert(bytes, ext));
    line = job.catch(() => {});
    const small = await job;
    await fsp.mkdir(folder(), { recursive: true });
    if (!small || small.length >= bytes.length) { await fsp.writeFile(kept + '.asis', '').catch(() => {}); return asIs; }
    await fsp.writeFile(kept + '.tmp', small).then(() => fsp.rename(kept + '.tmp', kept + '.webp')).catch(() => {});
    return { bytes: Buffer.from(small), ext: '.webp', small: true };
  }

  return {
    /**
     * The picture as it goes to Telegram; rejects when the file is missing or Fedo is closing.
     * @param {string} file
     * @returns {Promise<Copy>}
     */
    async shrink(file) {
      const { size, mtimeMs } = await fsp.stat(file);
      const kept = path.join(folder(), crypto.createHash('sha1').update([RECIPE, file.toLowerCase(), size, mtimeMs].join('|')).digest('hex'));
      const current = running.get(kept);
      if (current) return current;
      const job = make(file, kept).finally(() => running.delete(kept));
      running.set(kept, job);
      return job;
    },
    /** the last window is gone: a hidden one must not keep Fedo running */
    stop() {
      stopped = true;
      closeBench();
    },
    /** @param {boolean} [all] every copy, not only those unused for a month */
    async tidy(all = false) {
      if (all) { await fsp.rm(folder(), { recursive: true, force: true }).catch(() => {}); return; }
      for (const name of await fsp.readdir(folder()).catch(() => [])) {
        const file = path.join(folder(), name);
        const stat = await fsp.stat(file).catch(() => null);
        if (stat && Date.now() - stat.mtimeMs > CACHE_LIFE) await fsp.unlink(file).catch(() => {});
      }
    },
  };
}

module.exports = { createShrinker };
