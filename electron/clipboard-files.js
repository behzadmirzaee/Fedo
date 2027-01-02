// The file itself on the clipboard, so it can be pasted into Explorer, Telegram, an email…
const crypto = require('crypto');
const fsp = require('fs').promises;
const path = require('path');

const COPY_KEPT = 2 * 24 * 60 * 60 * 1000;

/** @param {{ ipcMain: Electron.IpcMain, app: Electron.App }} parts */
function setupClipboardFiles({ ipcMain, app }) {
  /** @param {string} p */
  async function putFileOnClipboard(p) {
    try { await fsp.access(p); } catch { return false; }
    const { execFile } = require('child_process');
    const run = (/** @type {string} */ cmd, /** @type {string[]} */ args, /** @type {NodeJS.ProcessEnv} */ env = {}) => new Promise((res) => execFile(cmd, args, { windowsHide: true, timeout: 15000, env: { ...process.env, ...env } }, (err) => res(!err)));
    if (process.platform === 'win32') {
      // the path travels in an environment variable, so no quoting can break the command
      return run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', 'Set-Clipboard -LiteralPath $env:FEDO_COPY_PATH'], { FEDO_COPY_PATH: p });
    }
    if (process.platform === 'darwin') {
      return run('osascript', ['-e', 'on run argv', '-e', 'set the clipboard to (POSIX file (item 1 of argv))', '-e', 'end run', p]);
    }
    return false;
  }
  ipcMain.handle('file:copy-to-clipboard', (_e, /** @type {string} */ p) => putFileOnClipboard(p));
  // a document as it stands on screen, as a file under its own name: copying never needs a save first.
  // The clipboard only points at the file, so it stays for a while and goes at a later start.
  const copiesDir = () => path.join(app.getPath('temp'), 'Fedo copies');
  ipcMain.handle('file:copy-text-to-clipboard', async (_e, /** @type {string} */ name, /** @type {string} */ content) => {
    const file = path.join(copiesDir(), crypto.randomUUID(), path.basename(String(name)));
    await fsp.mkdir(path.dirname(file), { recursive: true });
    await fsp.writeFile(file, String(content), 'utf8');
    return putFileOnClipboard(file);
  });
  async function tidyCopies() {
    for (const name of await fsp.readdir(copiesDir()).catch(() => [])) {
      const dir = path.join(copiesDir(), name);
      const stat = await fsp.stat(dir).catch(() => null);
      if (stat && Date.now() - stat.mtimeMs > COPY_KEPT) await fsp.rm(dir, { recursive: true, force: true }).catch(() => {});
    }
  }
  void app.whenReady().then(tidyCopies);
}

module.exports = { setupClipboardFiles };
