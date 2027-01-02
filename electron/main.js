// Fedo: main process. Starts the app and puts its parts together; each part lives in its own file.
const { app, autoUpdater, BrowserWindow, clipboard, ipcMain, dialog, shell, Menu, net, safeStorage } = require('electron');
const { promises: fsp } = require('fs');
const { DEFAULT_LOGO, savedLogo, showLogo } = require('./app-logo');
const { setupAppMenu } = require('./app-menu');
const { setupClipboardFiles } = require('./clipboard-files');
const { setupClosedWindows } = require('./closed-windows');
const { setupCustomThemes } = require('./custom-themes');
const { dataPaths, useDataFolder } = require('./data-folder');
const { setupDocumentFiles } = require('./document-files');
const { setupDocumentZip } = require('./document-zip');
const { setupDrafts } = require('./drafts');
const { setupExport } = require('./export-files');
const { setupFilePickers } = require('./file-pickers');
const { setupFolderTree } = require('./folder-tree');
const { setupHistory } = require('./history');
const { readJSON, writeJSON } = require('./json-file');
const { windowMaker } = require('./new-window');
const { setupOpeningFiles } = require('./opening-files');
const { setupPictureFiles } = require('./picture-files');
const { setupSettings } = require('./settings-store');
const { setupTabDrag } = require('./tab-drag');
const { setupTranslate } = require('./translate');
const { setupWatching } = require('./watch-files');
const { setupWindowCommands } = require('./window-commands');
const { createWindowList } = require('./window-list');
const { restoreWindows, setupWindowSession } = require('./window-session');
const { setupWindowTabs } = require('./window-tabs');

useDataFolder(app); // before the lock below, which is one for each data folder
// Windows: Chromium's own occlusion check can decide a window that is being moved by code (a tab torn off and
// following the pointer) is hidden and stop painting it, which leaves it white. Fedo's windows are few; skip the check.
if (process.platform === 'win32') app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');
if (!app.requestSingleInstanceLock()) app.quit();

const paths = dataPaths(app);
/** @typedef {{ uiLang?: string, logo?: string, lastSaveDir?: string, restoreSession?: boolean }} KnownSettings the ones read here */
/** @returns {Promise<KnownSettings>} */
const readSettings = () => readJSON(paths.settings(), {});
const isEnglish = async () => (await readSettings())?.uiLang === 'en';

/** @type {ReturnType<typeof import('./telegram').setup> | null} */
let telegram = null;

// ---------- windows ----------
const list = createWindowList({ BrowserWindow });
const { windowOf } = list;
const session = setupWindowSession({ ipcMain, list, read: () => readJSON(paths.session(), null), write: (saved) => writeJSON(paths.session(), saved) });
const watching = setupWatching({ ipcMain, changed: (file) => { list.broadcast('file-changed', file); } });
const createWindow = windowMaker({
  BrowserWindow, dialog, shell, list, session, isEnglish, settingsFile: paths.settings,
  closed: ({ pageId, last }) => {
    watching.release(pageId);
    if (last) telegram?.lastWindowClosed();
  },
});
const closed = setupClosedWindows({ ipcMain, list, session, createWindow, read: () => readJSON(paths.closed(), []), write: (items) => writeJSON(paths.closed(), items) });
const appMenu = setupAppMenu({ Menu, isEnglish, targetWindow: list.target });
const { isDragged } = setupTabDrag({ ipcMain, list, createWindow });
setupWindowTabs({ ipcMain, list, createWindow, isQuitting: session.isQuitting });
setupWindowCommands({ ipcMain, BrowserWindow, list, booted: () => { void appMenu.refresh(); } });
setupOpeningFiles({ ipcMain, app, list, session, closedState: closed.state, isDragged, isLeaving: () => !!telegram?.isLeaving() });

// ---------- files ----------
const pickers = setupFilePickers({
  dialog,
  read: () => readJSON(paths.picker(), {}),
  write: (kept) => writeJSON(paths.picker(), kept),
  otherwise: async () => [(await readSettings()).lastSaveDir, app.getPath('documents')],
});
const drafts = setupDrafts({ ipcMain, folder: paths.drafts, trailFolders: () => [paths.history(), paths.marks()] });
setupDocumentFiles({ ipcMain, shell, windowOf, isEnglish, pickers, images: paths.images });
setupDocumentZip({ ipcMain });
setupPictureFiles({ ipcMain, net, windowOf, isEnglish, pickers, images: paths.images });
setupClipboardFiles({ ipcMain, app });
setupFolderTree({ ipcMain });
setupExport({ ipcMain, app, BrowserWindow, windowOf, pickers });
setupHistory({ ipcMain, root: paths.history, readJSON, writeJSON });

// ---------- the rest ----------
require('./ai').setup({ ipcMain, net, safeStorage, app });
setupTranslate({ ipcMain, net });
setupSettings({ ipcMain, windows: () => BrowserWindow.getAllWindows(), read: (otherwise) => readJSON(paths.settings(), otherwise), write: (settings) => writeJSON(paths.settings(), settings) });
setupCustomThemes({ ipcMain, shell, folder: paths.themes });
require('./creator-photo').setupCreatorPhoto({ ipcMain, net, folder: () => app.getPath('userData') });
ipcMain.handle('app:set-logo', (_e, /** @type {string} */ id) => { showLogo(id, [...list.windows.values()].map(({ win }) => win)); });
ipcMain.handle('app:info', () => ({ version: app.getVersion(), userData: app.getPath('userData'), platform: process.platform, documents: app.getPath('documents'), desktop: app.getPath('desktop') }));
ipcMain.handle('shell:open-url', (_e, /** @type {string} */ url) => { if (/^(https?:|mailto:)/i.test(url)) shell.openExternal(url); });

/** «Save to Telegram» */
const startTelegram = () => require('./telegram').setup({
  ipcMain, BrowserWindow, net, safeStorage, app, shell, clipboard, autoUpdater,
  broadcast: list.broadcast,
  notify: (payload) => { const w = list.target(); if (w && !w.isDestroyed()) w.webContents.send('tg-notice', payload); },
  draftPath: (id) => drafts.fileOf(id, '.md'),
  apiBase: app.isPackaged ? undefined : process.env.FEDO_TELEGRAM_API,
});

// ---------- start and end ----------
void app.whenReady().then(async () => {
  await fsp.mkdir(paths.themes(), { recursive: true });
  await drafts.tidy();
  await appMenu.refresh();
  // the Dock already has the default one, from the app itself
  const logo = savedLogo(paths.settings());
  if (process.platform === 'darwin' && logo !== DEFAULT_LOGO) showLogo(logo, []);
  require('./updater');
  telegram = startTelegram();
  await closed.load();
  const saved = (await readSettings()).restoreSession === false ? null : await readJSON(paths.session(), null);
  restoreWindows({ saved, createWindow });
});
app.on('window-all-closed', () => app.quit());
app.on('before-quit', () => session.markQuitting());
