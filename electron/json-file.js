// Fedo's own small files: settings, session and the like, each one JSON.
const fsp = require('fs').promises;
const path = require('path');

/**
 * @template T
 * @param {string} file
 * @param {T} fallback for a file that is not there or is damaged
 * @returns {Promise<T>}
 */
async function readJSON(file, fallback) {
  try { return JSON.parse(await fsp.readFile(file, 'utf8')); } catch { return fallback; }
}

/** @param {string} file @param {unknown} data */
async function writeJSON(file, data) {
  await fsp.mkdir(path.dirname(file), { recursive: true });
  const tmp = file + '.' + process.pid + '.' + Math.random().toString(36).slice(2, 7) + '.tmp';
  await fsp.writeFile(tmp, JSON.stringify(data, null, 2), 'utf8');
  await fsp.rename(tmp, file);
}

module.exports = { readJSON, writeJSON };
