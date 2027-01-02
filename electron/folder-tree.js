// The documents of a folder, for the sidebar: Markdown files only, sensible depth.
const fsp = require('fs').promises;
const path = require('path');

const SKIP = new Set(['node_modules', '.git', '.svn', '.hg', '.idea', '.vscode', '__pycache__']);

/** @typedef {{ type: 'dir', name: string, path: string, children: Item[] } | { type: 'file', name: string, path: string }} Item */

/** @param {string} dir @param {number} depth @returns {Promise<Item[]>} */
async function walk(dir, depth) {
  let entries;
  try { entries = await fsp.readdir(dir, { withFileTypes: true }); } catch { return []; }
  /** @type {Item[]} */
  const out = [];
  for (const e of entries) {
    if (e.name.startsWith('.') || SKIP.has(e.name)) continue;
    const full = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (depth <= 0) continue;
      const children = await walk(full, depth - 1);
      if (children.length) out.push({ type: 'dir', name: e.name, path: full, children });
    } else if (/\.(md|markdown|mdown|mkd|txt)$/i.test(e.name)) {
      out.push({ type: 'file', name: e.name, path: full });
    }
  }
  out.sort((a, b) => (a.type === b.type ? a.name.localeCompare(b.name, 'fa') : a.type === 'dir' ? -1 : 1));
  return out;
}

/** @param {{ ipcMain: Electron.IpcMain }} parts */
function setupFolderTree({ ipcMain }) {
  ipcMain.handle('file:tree', async (_e, /** @type {string} */ dir) => walk(dir, 6));
}

module.exports = { setupFolderTree };
