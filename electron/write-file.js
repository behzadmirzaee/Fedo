// Writes a document. The file itself is written, not a new one put in its place: its permissions, links to it and what a
// sync program knows about it stay. When writing fails half-way, what was in it comes back.
const path = require('path');
const fsp = require('fs').promises;

/** @param {string} code @param {string} message */
const systemError = (code, message) => Object.assign(new Error(`${code}: ${message}`), { code });

/** what is free on that disk, in bytes; as much as you like when the system does not say @param {string} folder */
async function roomIn(folder) {
  try {
    const { bavail, bsize } = await fsp.statfs(folder);
    return bavail * bsize;
  } catch { return Infinity; }
}

/** what is in the file reaches the disk before «saved» is said; some network drives cannot do this @param {string} file */
async function settle(file) {
  const handle = await fsp.open(file, 'r+').catch(() => null);
  if (!handle) return;
  await handle.sync().catch(() => {});
  await handle.close().catch(() => {});
}

/**
 * @param {string} file
 * @param {string} text
 */
async function writeDocument(file, text) {
  const bytes = Buffer.from(text, 'utf8');
  const before = await fsp.readFile(file).catch(() => null);
  // writing starts by emptying the file: better not to start than to stop half-way
  if (bytes.length > (before?.length ?? 0) + await roomIn(path.dirname(file))) throw systemError('ENOSPC', 'no space left on device, write');
  try {
    await fsp.writeFile(file, bytes);
  } catch (error) {
    const now = await fsp.readFile(file).catch(() => null);
    if (before && now && !now.equals(before)) await fsp.writeFile(file, before).catch(() => {});
    if (!before && now) await fsp.unlink(file).catch(() => {}); // half of a new file is no use
    throw error;
  }
  await settle(file);
}

module.exports = { writeDocument };
