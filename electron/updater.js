// Updates from GitHub Releases (no server of our own).
// The installed app (NSIS) checks the latest release, downloads it and installs it.
// The portable zip build cannot replace itself, so it only checks and points to the download page.
const { app, BrowserWindow, ipcMain, shell } = require('electron');
const fs = require('fs');
const path = require('path');
const { forgetBlockMap } = require('./update-cache');
const { isBeta, isNewer, newestRelease } = require('./versions');

const OWNER = 'behzadmirzaee';
const REPO = 'Fedo';
const RELEASES = `https://github.com/${OWNER}/${REPO}/releases`;
const EVERY = 6 * 60 * 60 * 1000;
/** a check that failed (no internet yet, a VPN that was still connecting) comes back sooner; the last one repeats */
const RETRY = [1, 5, 30].map((minutes) => minutes * 60 * 1000);

let updater = null;
let timer = null;
let retryTimer = null;
let failures = 0;
let config = { auto: true, download: false, installOnQuit: true, beta: false };
const state = { status: 'idle', current: app.getVersion(), beta: isBeta(app.getVersion()), version: null, percent: 0, checkedAt: 0, error: null, manual: false, url: RELEASES };

const installed = () => {
  if (!app.isPackaged || process.platform !== 'win32') return false;
  try { return fs.readdirSync(path.dirname(process.execPath)).some((f) => /^Uninstall .*\.exe$/i.test(f)); } catch { return false; }
};
function broadcast() {
  for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed()) w.webContents.send('update-state', { ...state });
}
function set(patch) { Object.assign(state, patch); broadcast(); }

/** a release without a file for the Mac is no news there @param {import('./versions').Release} release */
const isForThisSystem = (release) => process.platform !== 'darwin' || (release.assets ?? []).some(({ name }) => /-mac-/.test(name));

// portable build (or a dev run): ask the GitHub API for the newest release, nothing more. GitHub's «latest» is never a beta
async function checkByApi() {
  const res = await fetch(`https://api.github.com/repos/${OWNER}/${REPO}/releases${config.beta ? '?per_page=20' : '/latest'}`, { headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'Fedo' } });
  if (res.status === 404) return set({ status: 'none', checkedAt: Date.now() });
  if (!res.ok) throw new Error('GitHub ' + res.status);
  const answer = await res.json();
  const r = newestRelease((config.beta ? answer : [answer]).filter(isForThisSystem)) || {};
  const v = String(r.tag_name || '').replace(/^v/, '');
  if (v && isNewer(v, state.current)) set({ status: 'available', version: v, url: r.html_url || RELEASES, checkedAt: Date.now() });
  else set({ status: 'none', checkedAt: Date.now() });
}

function setupUpdater() {
  if (updater || !installed()) return;
  ({ autoUpdater: updater } = require('electron-updater'));
  updater.autoDownload = config.download;
  updater.autoInstallOnAppQuit = config.installOnQuit;
  updater.allowPrerelease = config.beta;
  updater.on('checking-for-update', () => set({ status: 'checking', error: null }));
  updater.on('update-available', (i) => set({ status: state.status === 'downloading' ? 'downloading' : 'available', version: i.version, checkedAt: Date.now(), url: `${RELEASES}/tag/v${i.version}` }));
  updater.on('update-not-available', () => set({ status: 'none', checkedAt: Date.now() }));
  updater.on('download-progress', (p) => set({ status: 'downloading', percent: Math.round(p.percent || 0), transferred: p.transferred || 0, total: p.total || 0, speed: p.bytesPerSecond || 0 }));
  updater.on('update-downloaded', (i) => set({ status: 'downloaded', version: i.version, percent: 100 }));
  updater.on('error', (e) => set({ status: 'error', failedDownload: state.status === 'downloading' || state.failedDownload, error: String((e && e.message) || e).split('\n')[0].slice(0, 200), checkedAt: Date.now() }));
}

function retryLater() {
  if (!config.auto || !app.isPackaged) return;
  retryTimer = setTimeout(check, RETRY[Math.min(failures, RETRY.length - 1)]);
  failures += 1;
}

// an update that is ready stays ready until it is installed; a version that came out since is found after the restart
async function check() {
  if (['checking', 'downloading', 'downloaded'].includes(state.status)) return state;
  clearTimeout(retryTimer);
  set({ status: 'checking', error: null, manual: !installed() });
  try {
    if (installed()) { setupUpdater(); await forgetBlockMap(); await updater.checkForUpdates(); }
    else await checkByApi();
    failures = 0;
  } catch (e) {
    set({ status: 'error', error: String((e && e.message) || e).split('\n')[0].slice(0, 200), checkedAt: Date.now() });
    retryLater();
  }
  return state;
}

function schedule() {
  clearInterval(timer);
  timer = null;
  if (!config.auto) clearTimeout(retryTimer);
  if (!config.auto || !app.isPackaged) return;
  timer = setInterval(check, EVERY);
}

ipcMain.handle('update:state', () => ({ ...state, manual: !installed() }));
ipcMain.handle('update:check', () => check());
ipcMain.handle('update:download', async () => {
  if (!installed()) { shell.openExternal(state.url || RELEASES); return state; }
  setupUpdater();
  if (state.status !== 'available' && state.status !== 'error') return state;
  set({ status: 'downloading', percent: 0, transferred: 0, total: 0, speed: 0, error: null, failedDownload: false });
  try { await updater.downloadUpdate(); } catch (e) { set({ status: 'error', failedDownload: true, error: String((e && e.message) || e).split('\n')[0] }); }
  return state;
});
// the renderer has already saved or confirmed unsaved work before asking for this
ipcMain.handle('update:install', () => {
  if (!updater || state.status !== 'downloaded') return false;
  for (const w of BrowserWindow.getAllWindows()) w.removeAllListeners('close');
  setImmediate(() => updater.quitAndInstall(false, true));
  return true;
});
ipcMain.handle('update:open-page', (_e, which) => shell.openExternal(which === 'notes' && state.version ? `${RELEASES}/tag/v${state.version}` : RELEASES));
ipcMain.handle('update:config', (_e, c) => {
  const first = !config._set;
  const wasBeta = config.beta;
  config = { ...config, ...c, _set: true };
  if (updater) { updater.autoDownload = !!config.download; updater.autoInstallOnAppQuit = !!config.installOnQuit; updater.allowPrerelease = !!config.beta; }
  schedule();
  // first check shortly after start, so it never slows the window down
  if (first && config.auto && app.isPackaged) setTimeout(check, 8000);
  else if (!first && wasBeta !== config.beta && app.isPackaged && state.status !== 'downloaded') check();
  return true;
});

module.exports = { RELEASES };
