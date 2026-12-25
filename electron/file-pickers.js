// The system's own windows for choosing files, in the folder used last. Windows kept that folder by itself, but since
// Electron 43 a window that is given no folder always starts in Downloads (#130).
const fsp = require('fs').promises;
const path = require('path');

/** a drive that is gone can take very long to say so */
const ANSWERS_WITHIN = 800;

/** @param {string | undefined} folder */
async function isThere(folder) {
  if (!folder) return false;
  const found = fsp.stat(folder).then((stat) => stat.isDirectory(), () => false);
  /** @type {Promise<boolean>} */
  const tooLate = new Promise((done) => { setTimeout(() => { done(false); }, ANSWERS_WITHIN); });
  return Promise.race([found, tooLate]);
}

/**
 * `read` and `write` keep the folder for the next start; `otherwise`: folders for the first time, the best one first.
 * @param {{
 *   dialog: Pick<import('electron').Dialog, 'showOpenDialog' | 'showSaveDialog'>,
 *   read: () => Promise<{ folder?: string }>, write: (kept: { folder: string }) => Promise<void>, otherwise: () => Promise<(string | undefined)[]>,
 * }} parts
 */
function setupFilePickers({ dialog, read, write, otherwise }) {
  /** @type {string | undefined} */
  let last;

  async function startFolder() {
    last ??= (await read()).folder;
    for (const folder of [last, ...await otherwise()]) if (await isThere(folder)) return folder;
    return undefined;
  }

  /** @param {string} chosen */
  function remember(chosen) {
    const folder = path.dirname(chosen);
    if (folder === last) return;
    last = folder;
    write({ folder }).catch(() => {}); // it is only a convenience
  }

  return {
    /** @param {import('electron').BrowserWindow} win @param {import('electron').OpenDialogOptions} options */
    async open(win, options) {
      const answer = await dialog.showOpenDialog(win, { defaultPath: await startFolder(), ...options });
      if (!answer.canceled && answer.filePaths[0]) remember(answer.filePaths[0]);
      return answer;
    },
    /** `defaultPath` may be only a name: it goes into the folder used last. @param {import('electron').BrowserWindow} win @param {import('electron').SaveDialogOptions & { defaultPath: string }} options */
    async save(win, options) {
      const folder = path.isAbsolute(options.defaultPath) ? undefined : await startFolder();
      const answer = await dialog.showSaveDialog(win, { ...options, defaultPath: path.join(folder ?? '', options.defaultPath) });
      if (!answer.canceled && answer.filePath) remember(answer.filePath);
      return answer;
    },
  };
}

module.exports = { setupFilePickers };
