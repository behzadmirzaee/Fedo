// Drafts: the text of documents with unsaved changes, so closing a tab, closing Fedo or a crash loses nothing.
// `about` (renderer/src/drafts.ts) is kept beside the text and says which document it belongs to. With `about.closed`
// its tab was closed: it waits in the «recent» lists for a while instead of coming back by itself.

const fs = require('fs');
const path = require('path');

const fsp = fs.promises;
const CLOSED_KEPT = 30 * 24 * 60 * 60 * 1000;

/**
 * @typedef {{ closed?: number, [key: string]: unknown }} About
 * @param {{
 *   ipcMain: Electron.IpcMain,
 *   folder: () => string,
 *   trailFolders: () => string[],
 * }} deps `trailFolders` keep the versions and Fedora's changes of documents without a file, each under `draft-<id>`
 */
function setupDrafts({ ipcMain, folder, trailFolders }) {
  /**
   * @param {string} id
   * @param {string} ext
   */
  const fileOf = (id, ext) => path.join(folder(), id.replace(/[^\w-]/g, '') + ext);
  /**
   * @param {string} file
   * @param {string} text
   */
  async function writeWhole(file, text) {
    await fsp.writeFile(file + '.tmp', text, 'utf8');
    await fsp.rename(file + '.tmp', file);
  }
  /**
   * @param {string} id
   * @returns {Promise<About>}
   */
  const aboutOf = (id) => fsp.readFile(fileOf(id, '.json'), 'utf8').then((text) => JSON.parse(text)).catch(() => ({}));
  const ids = async () => (await fsp.readdir(folder()).catch(() => /** @type {string[]} */ ([]))).filter((name) => name.endsWith('.md')).map((name) => name.slice(0, -3));
  /** @param {string} id */
  async function read(id) {
    const file = fileOf(id, '.md');
    try { return { id, content: await fsp.readFile(file, 'utf8'), mtime: (await fsp.stat(file)).mtimeMs, about: await aboutOf(id) }; } catch { return null; }
  }
  /** @param {string} id */
  async function remove(id) {
    for (const ext of ['.md', '.json']) await fsp.rm(fileOf(id, ext), { force: true }).catch(() => {});
  }

  // one at a time: a delete must never overtake the save before it, or an old draft would come back
  /** @type {Promise<unknown>} */
  let work = Promise.resolve();
  /**
   * @template T
   * @param {() => Promise<T>} run
   * @returns {Promise<T>}
   */
  function inOrder(run) {
    const done = work.then(run);
    work = done.catch(() => {});
    return done;
  }

  ipcMain.handle('drafts:save', (_e, id, content, about) => inOrder(async () => {
    await fsp.mkdir(folder(), { recursive: true });
    await writeWhole(fileOf(id, '.json'), JSON.stringify(about || {}));
    await writeWhole(fileOf(id, '.md'), content);
  }));
  ipcMain.handle('drafts:delete', (_e, id) => inOrder(() => remove(id)));
  ipcMain.handle('drafts:read', (_e, id) => inOrder(() => read(id)));
  ipcMain.handle('drafts:list', async () => {
    const all = await Promise.all((await ids()).map(read));
    return all.flatMap((draft) => draft ?? []).sort((a, b) => a.mtime - b.mtime);
  });
  // what the «recent» lists show: no texts, they can be long
  ipcMain.handle('drafts:closed', () => inOrder(async () => {
    const all = await Promise.all((await ids()).map(async (id) => ({ id, about: await aboutOf(id) })));
    return all.filter((draft) => draft.about.closed);
  }));

  /** at start: closed ones past their time go, and so do the versions of documents that no longer exist */
  async function tidy() {
    for (const id of await ids()) {
      const { closed } = await aboutOf(id);
      if (closed && Date.now() - closed > CLOSED_KEPT) await remove(id);
    }
    const left = new Set((await ids()).map((id) => `draft-${id}`));
    for (const place of trailFolders()) {
      for (const name of await fsp.readdir(place).catch(() => /** @type {string[]} */ ([]))) {
        if (name.startsWith('draft-') && !left.has(path.parse(name).name)) await fsp.rm(path.join(place, name), { recursive: true, force: true }).catch(() => {});
      }
    }
  }
  return { fileOf, tidy: () => inOrder(tidy) };
}

module.exports = { setupDrafts };
