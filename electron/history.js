// The versions of each document. Layout: userData/history/<key>/index.json + <id>.md

const path = require('path');
const fsp = require('fs').promises;
const crypto = require('crypto');
const { keyFor, hasOwnName } = require('./doc-key');

const MAX_VERSIONS = 300;
/** made without anyone asking: these make room first */
const BY_ITSELF = new Set(['auto', 'save']);
const WORTH_MORE = 8;

/** @typedef {{ id: string, time: number, kind: string, label: string, size: number, hash: string }} Version */
/** @typedef {{ path: string, versions: Version[] }} Index */

/**
 * The version nobody would miss: the older they are, the further apart the ones that stay. The first and the last
 * one stay, and so do those with a name.
 * @param {Version[]} versions from old to new
 * @param {number} now
 */
function leastMissed(versions, now) {
  let found = -1;
  let least = Infinity;
  versions.forEach((version, i) => {
    const before = versions[i - 1];
    const after = versions[i + 1];
    if (version.label || !before || !after) return;
    const missed = (after.time - before.time + 1) / Math.max(1, now - version.time) * (BY_ITSELF.has(version.kind) ? 1 : WORTH_MORE);
    if (missed < least) { least = missed; found = i; }
  });
  return found;
}

/**
 * @param {{
 *   ipcMain: import('electron').IpcMain, root: () => string,
 *   readJSON: <T>(file: string, otherwise: T) => Promise<T>, writeJSON: (file: string, data: unknown) => Promise<void>,
 * }} parts
 */
function setupHistory({ ipcMain, root, readJSON, writeJSON }) {
  // one thing at a time: two that read the same list would each write it without the other's version
  /** @type {Promise<unknown>} */
  let work = Promise.resolve();
  /**
   * @param {string} channel
   * @param {(...args: any[]) => Promise<unknown>} run
   */
  const handle = (channel, run) => ipcMain.handle(channel, (_e, ...args) => {
    const done = work.then(() => run(...args));
    work = done.catch(() => {});
    return done;
  });
  /** @param {string} name */
  const folderOf = (name) => path.join(root(), keyFor(name));
  /** @param {string} dir */
  const indexOf = (dir) => path.join(dir, 'index.json');
  /** @param {string} name */
  async function open(name) {
    const dir = folderOf(name);
    /** @type {Index} */
    const none = { path: name, versions: [] };
    return { dir, index: await readJSON(indexOf(dir), none) };
  }
  /** @param {string} dir @param {string} id */
  const remove = (dir, id) => fsp.unlink(path.join(dir, id + '.md')).catch(() => {});

  handle('history:list', async (name) => (await open(name)).index.versions.toReversed());

  handle('history:add', async (name, content, kind, label) => {
    const { dir, index } = await open(name);
    const hash = crypto.createHash('sha1').update(content).digest('hex');
    const last = index.versions.at(-1);
    if (last && last.hash === hash) {
      if (label && !last.label) { last.label = label; await writeJSON(indexOf(dir), index); }
      return { skipped: true, id: last.id };
    }
    const now = Date.now();
    const id = now.toString(36) + Math.random().toString(36).slice(2, 6);
    await fsp.mkdir(dir, { recursive: true });
    await fsp.writeFile(path.join(dir, id + '.md'), content, 'utf8');
    index.path = name;
    index.versions.push({ id, time: now, kind, label: label || '', size: content.length, hash });
    const gone = [];
    while (index.versions.length > MAX_VERSIONS) {
      const at = leastMissed(index.versions, now);
      if (at < 0) break;
      gone.push(...index.versions.splice(at, 1));
    }
    await writeJSON(indexOf(dir), index);
    for (const old of gone) await remove(dir, old.id);
    return { id };
  });

  handle('history:read', (name, id) => fsp.readFile(path.join(folderOf(name), id + '.md'), 'utf8'));

  handle('history:label', async (name, id, label) => {
    const { dir, index } = await open(name);
    const version = index.versions.find((x) => x.id === id);
    if (version) { version.label = label; await writeJSON(indexOf(dir), index); }
  });

  handle('history:delete', async (name, id) => {
    const { dir, index } = await open(name);
    index.versions = index.versions.filter((x) => x.id !== id);
    await writeJSON(indexOf(dir), index);
    await remove(dir, id);
  });

  // keep history when a file is renamed via "save as", and when a document that had no file gets one
  handle('history:move', async (from, to) => {
    const [a, b] = [folderOf(from), folderOf(to)];
    if (a === b || !await fsp.stat(a).catch(() => null)) return;
    const own = hasOwnName(from); // nobody else needs what is kept under its own name
    /** @type {Index | null} */
    const known = await readJSON(indexOf(b), null);
    if (known && !own) return;
    await fsp.cp(a, b, { recursive: true, filter: (file) => !known || path.basename(file) !== 'index.json' });
    /** @type {Index} */
    const moved = await readJSON(indexOf(a), { path: from, versions: [] });
    const versions = [...(known ? known.versions : []), ...moved.versions].sort((x, y) => x.time - y.time);
    await writeJSON(indexOf(b), { path: to, versions });
    if (own) await fsp.rm(a, { recursive: true, force: true });
  });
}

module.exports = { leastMissed, setupHistory };
