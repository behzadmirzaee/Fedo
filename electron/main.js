// Fedo: main process
const { app, autoUpdater, BrowserWindow, clipboard, ipcMain, dialog, shell, Menu, net, safeStorage } = require('electron');
const path = require('path');
const fs = require('fs');
const fsp = fs.promises;
const crypto = require('crypto');
const { followDisplay } = require('./taskbar-display');
const { keyFor, hasOwnName } = require('./doc-key');
const { setupClosed } = require('./closed');
const { setupDrafts } = require('./drafts');
const { openFile } = require('./open-file');
const { readText } = require('./text-file');
const { setupSettings } = require('./settings-store');
const { picturesOf, settle } = require('./telegram/bundle');

const isDev = !!process.env.VITE_DEV_URL;

// The app used to be called Neveshtar: carry its settings, history and drafts over once.
app.setName('Fedo');
try {
  const newDir = path.join(app.getPath('appData'), 'Fedo');
  const oldDir = path.join(app.getPath('appData'), 'Neveshtar');
  const explicit = process.argv.some((a) => a.startsWith('--user-data-dir'));
  if (!explicit) {
    app.setPath('userData', newDir);
    if (fs.existsSync(oldDir) && !fs.existsSync(path.join(newDir, 'settings.json'))) {
      fs.mkdirSync(newDir, { recursive: true });
      for (const f of ['settings.json', 'session.json', 'history', 'drafts', 'themes', 'images']) {
        const src = path.join(oldDir, f);
        if (fs.existsSync(src)) fs.cpSync(src, path.join(newDir, f), { recursive: true });
      }
    }
  }
} catch {}
const LOGOS_DIR = path.join(__dirname, '..', 'build', 'logos');
const logoPath = (id) => {
  const p = path.join(LOGOS_DIR, `${String(id || '08').replace(/[^\w-]/g, '')}.png`);
  return fs.existsSync(p) ? p : path.join(__dirname, '..', 'build', 'icon.png');
};
// ---------- windows ----------
// Every window is a full Fedo window (its own tabs). One of them is the "main" window: it gets
// files opened from Windows. All windows, with their tabs, groups, place and size, come back next time,
// except a window the user closed by hand while others stayed open.
const windows = new Map(); // id -> { win, ready, pending, payload, role, forceClose }
let mainId = null;
let lastFocusedId = null;
const W = (e) => BrowserWindow.fromWebContents(e.sender);
const stateOf = (w) => (w ? windows.get(w.id) : null);
function targetWindow() {
  const pick = windows.get(lastFocusedId) || windows.get(mainId) || [...windows.values()][0];
  return pick ? pick.win : null;
}

// ---------- single instance: every file opens as a tab in an existing window ----------
// Windows: Chromium's own occlusion check can decide a window that is being moved by code (a tab torn off and
// following the pointer) is hidden and stop painting it, which leaves it white. Fedo's windows are few; skip the check.
if (process.platform === 'win32') app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');
let telegram = null;
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', (_e, argv, cwd) => {
    const files = filesFromArgv(argv, cwd);
    const w = targetWindow();
    if (w) {
      if (w.isMinimized()) w.restore();
      w.focus();
      files.forEach((f) => sendOpen(f, w));
    } else if (telegram && telegram.isLeaving()) {
      // the windows are gone and Fedo only finishes its last upload: come back right after, with these files
      app.relaunch({ args: argv.slice(1).map((a) => (a.startsWith('-') ? a : path.resolve(cwd, a))) });
    }
  });
}

function filesFromArgv(argv, cwd = process.cwd()) {
  return argv
    .slice(app.isPackaged ? 1 : 2)
    .filter((a) => !a.startsWith('-'))
    .map((a) => path.resolve(cwd, a))
    .filter((p) => {
      try { return fs.statSync(p).isFile(); } catch { return false; }
    });
}

// ---------- paths ----------
const userDir = () => app.getPath('userData');
const historyRoot = () => path.join(userDir(), 'history');
const themesDir = () => path.join(userDir(), 'themes');
const settingsFile = () => path.join(userDir(), 'settings.json');
const sessionFile = () => path.join(userDir(), 'session.json');
const closedFile = () => path.join(userDir(), 'closed.json');

async function readJSON(file, fallback) {
  try { return JSON.parse(await fsp.readFile(file, 'utf8')); } catch { return fallback; }
}
async function writeJSON(file, data) {
  await fsp.mkdir(path.dirname(file), { recursive: true });
  const tmp = file + '.' + process.pid + '.' + Math.random().toString(36).slice(2, 7) + '.tmp';
  await fsp.writeFile(tmp, JSON.stringify(data, null, 2), 'utf8');
  await fsp.rename(tmp, file);
}

// ---------- window ----------
const TITLEBAR_H = 52;
/** opts: { payload, alwaysOnTop, x, y, width, height } */
function createWindow(opts = {}) {
  const role = mainId == null ? 'main' : 'extra';
  const win = new BrowserWindow({
    width: opts.width || (role === 'main' ? 1280 : 900),
    height: opts.height || (role === 'main' ? 820 : 680),
    x: opts.x, y: opts.y,
    minWidth: 420,
    minHeight: 320,
    title: 'Fedo',
    backgroundColor: '#ECECF0',
    autoHideMenuBar: true,
    // Windows: no native title bar. The app's top bar is the title bar, and Windows draws its own
    // caption buttons (− □ ✕, with snap layouts) over its right end.
    ...(process.platform === 'win32' ? { titleBarStyle: 'hidden', titleBarOverlay: { color: '#ECECF0', symbolColor: '#1D1D1F', height: TITLEBAR_H } } : {}),
    alwaysOnTop: !!opts.alwaysOnTop,
    // hidden until the page has its theme on (see 'win:painted'), so it never flashes the default look;
    // a window torn off by dragging appears at once, without taking focus, so the drag keeps going
    show: false,
    icon: logoPath(readLogoSync()),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: true,
      // a window torn off by dragging is never the focused one while it opens: don't let Chromium hold back its painting
      backgroundThrottling: !opts.inactive,
    },
  });
  const st = { win, ready: false, pending: [], payload: opts.payload || null, role, forceClose: false };
  windows.set(win.id, st);
  if (role === 'main') mainId = win.id;
  lastFocusedId = win.id;
  win.on('focus', () => { lastFocusedId = win.id; });
  followDisplay(win);
  if (opts.alwaysOnTop) win.setAlwaysOnTop(true, 'floating');
  if (opts.inactive) {
    // shown (without taking focus) once its first frame is ready, so it never appears as an empty white box
    let shown = false;
    st.reveal = () => {
      if (shown || win.isDestroyed()) return;
      shown = true;
      win.showInactive();
      win.webContents.invalidate();
    };
    win.once('ready-to-show', st.reveal);
    setTimeout(st.reveal, 700);
  } else {
    let shown = false;
    st.reveal = () => {
      if (shown || win.isDestroyed()) return;
      shown = true;
      if (opts.maximize) win.maximize(); else win.show();
    };
    // in case the page never says it is ready (an error while starting): show it anyway
    win.once('ready-to-show', () => setTimeout(st.reveal, 2500));
  }

  Menu.setApplicationMenu(null);
  const ses = win.webContents.session;
  ses.setSpellCheckerLanguages(['en-US']);
  ses.setSpellCheckerEnabled(false);
  // allow reading the list of installed fonts (font picker) and the clipboard
  const ALLOWED = new Set(['local-fonts', 'clipboard-read', 'clipboard-sanitized-write', 'fullscreen']);
  ses.setPermissionRequestHandler((_wc, perm, cb) => cb(ALLOWED.has(perm)));
  ses.setPermissionCheckHandler((_wc, perm) => ALLOWED.has(perm));

  if (isDev) win.loadURL(process.env.VITE_DEV_URL);
  else win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));

  // links open in the browser, never in a new app window
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (url !== win.webContents.getURL()) {
      e.preventDefault();
      if (/^https?:/.test(url)) shell.openExternal(url);
    }
  });
  win.webContents.on('found-in-page', (_e, r) => win.webContents.send('found', { active: r.activeMatchOrdinal, total: r.matches }));

  win.on('close', (e) => {
    if (st.forceClose) return;
    e.preventDefault();
    win.webContents.send('request-close');
  });
  // remember where the window is, so it comes back in the same place
  const moved = () => { if (winSessions.has(win.id)) writeSessionSoon(); };
  win.on('move', moved); win.on('resize', moved);
  win.on('maximize', moved); win.on('unmaximize', moved);
  win.on('always-on-top-changed', moved);
  // right-click on the empty part of the top bar (a window-drag area): Fedo's own tab-bar menu instead of
  // the Windows window menu, which stays on Alt+Space
  win.on('system-context-menu', (e) => {
    e.preventDefault();
    const { screen } = require('electron');
    const p = screen.getCursorScreenPoint(), c = win.getContentBounds(), z = win.webContents.getZoomFactor() || 1;
    win.webContents.send('strip-menu', (p.x - c.x) / z, (p.y - c.y) / z);
  });
  // the keyboard language changed (Alt+Shift, Win+Space, the taskbar button): tell the page, which shows
  // the empty-line placeholder in that language. Windows sends WM_INPUTLANGCHANGE with the new layout,
  // whose low word is its language id.
  if (process.platform === 'win32') {
    const RTL_LANGS = new Set([0x01, 0x0d, 0x20, 0x29, 0x63, 0x8c, 0x92]); // Arabic, Hebrew, Urdu, Persian, Pashto, Dari, Kurdish
    const tell = (langId) => {
      st.kbdAt = Date.now();
      st.kbdLang = RTL_LANGS.has(langId & 0x3ff) ? 'fa' : 'en';
      if (!win.isDestroyed()) win.webContents.send('kbd-lang', st.kbdLang);
    };
    win.hookWindowMessage(0x0051, (_wParam, lParam) => {
      try { tell(lParam.readUInt16LE(0)); } catch { /* an unexpected message shape: ignore */ }
    });
    // At start no switch happens, and Windows may have set the layout before the page could listen, so
    // ask Windows once which layout this window's thread has, and repeat what is known once the page is up.
    win.webContents.on('did-finish-load', () => {
      if (st.kbdLang) win.webContents.send('kbd-lang', st.kbdLang);
      const hwnd = win.getNativeWindowHandle();
      const h = hwnd.length >= 8 ? hwnd.readBigUInt64LE(0) : BigInt(hwnd.readUInt32LE(0));
      const ps = 'Add-Type -TypeDefinition \'using System;using System.Runtime.InteropServices;public static class FedoKbd{'
        + '[DllImport("user32.dll")]public static extern IntPtr GetKeyboardLayout(uint t);'
        + '[DllImport("user32.dll")]public static extern uint GetWindowThreadProcessId(IntPtr h,IntPtr p);}\';'
        + `[FedoKbd]::GetKeyboardLayout([FedoKbd]::GetWindowThreadProcessId([IntPtr]${h},[IntPtr]::Zero)).ToInt64() -band 0xFFFF`;
      const asked = Date.now();
      // sent encoded, so no quoting of the script can go wrong on its way to PowerShell
      const enc = Buffer.from(ps, 'utf16le').toString('base64');
      require('child_process').execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', enc], { windowsHide: true, timeout: 10000 }, (err, out) => {
        const id = parseInt(String(out || '').trim(), 10);
        // a switch heard while PowerShell was answering is newer: keep it
        if (!err && id > 0 && !(st.kbdAt > asked)) tell(id);
      });
    });
  }
  // Windows is shutting down or restarting: every window is closing, none of them "by hand"
  win.on('query-session-end', () => markQuitting());
  win.on('session-end', () => markQuitting());
  win.on('closed', () => {
    windows.delete(win.id);
    if (!windows.size && telegram) telegram.lastWindowClosed();
    // closed by hand while other windows stay open: it is not brought back next time
    if (!quitting && windows.size > 0 && winSessions.delete(win.id)) writeSession();
    if (mainId === win.id) {
      // another window takes over as the main one
      const next = [...windows.values()][0];
      mainId = next ? next.win.id : null;
      if (next) { next.role = 'main'; next.win.webContents.send('set-role', 'main'); }
    }
    if (lastFocusedId === win.id) lastFocusedId = mainId;
  });
  win.webContents.on('did-start-loading', () => { st.ready = false; });
  return win;
}

// files are queued until the renderer says it is ready, so none get lost at startup
let startupTaken = false;
function sendOpen(p, w = targetWindow()) {
  if (!w) { pendingFirst.push(p); return; }
  const st = stateOf(w);
  if (st && st.ready) w.webContents.send('open-path', p);
  else if (st) st.pending.push(p);
}
const pendingFirst = [];
ipcMain.handle('app:ready', (e) => {
  const w = W(e);
  const st = stateOf(w);
  if (!st) return { files: [], role: 'main' };
  // the page was loaded again (another language): its own tabs come back, not those of the other windows
  const own = winSessions.get(w.id);
  if (own && !st.payload) {
    const claimed = [...winSessions].filter(([id]) => id !== w.id).flatMap(([, data]) => data.tabs.filter((t) => t.draft).map((t) => t.draft));
    if (own.tabs.length || st.role === 'main') st.payload = { restore: own, claimed };
  }
  st.ready = true;
  let files = [];
  if (st.role === 'main' && !startupTaken) { files = [...filesFromArgv(process.argv), ...pendingFirst.splice(0)]; startupTaken = true; }
  files.push(...st.pending.splice(0));
  const payload = st.payload; st.payload = null;
  return { files, role: st.role, payload, closed: closed.state(), alwaysOnTop: w.isAlwaysOnTop(), dragging: !!(drag && drag.winId === w.id) };
});

// macOS "open with"
app.on('open-file', (e, p) => {
  e.preventDefault();
  sendOpen(p);
});

app.whenReady().then(async () => {
  await fsp.mkdir(themesDir(), { recursive: true });
  await drafts.tidy();
  require('./updater');
  startTelegram();
  await closed.load();
  await restoreWindows();
});
app.on('window-all-closed', () => app.quit());
app.on('before-quit', () => markQuitting());

// ---------- session: every window's tabs, groups, place and size ----------
const winSessions = new Map(); // window id -> { tabs, active, groups, main, bounds, maximized, alwaysOnTop }
let quitting = false;
let quitT = null;
function markQuitting() {
  quitting = true;
  // a quit that a window cancelled ("انصراف" in the save dialog) does not leave the app thinking it is quitting
  clearTimeout(quitT);
  quitT = setTimeout(() => { quitting = false; }, 20000);
}
function geometry(id) {
  const st = windows.get(id);
  if (!st || st.win.isDestroyed()) return null;
  const w = st.win;
  return { main: st.role === 'main', bounds: w.getNormalBounds(), maximized: w.isMaximized(), alwaysOnTop: w.isAlwaysOnTop() };
}
let writing = Promise.resolve();
let sessionT = null;
function writeSessionSoon() { clearTimeout(sessionT); sessionT = setTimeout(writeSession, 600); }
function writeSession() {
  clearTimeout(sessionT);
  const list = [];
  for (const [id, data] of winSessions) {
    const g = geometry(id);
    if (g) Object.assign(data, g); // a window that already closed keeps what it had last
    list.push(data);
  }
  list.sort((a, b) => (b.main ? 1 : 0) - (a.main ? 1 : 0));
  writing = writing.then(() => writeJSON(sessionFile(), { v: 2, windows: list })).catch(() => {});
  return writing;
}
/** a saved place on screen, if it is still on a connected monitor; else the size alone */
function placeFor(e) {
  const b = e && e.bounds;
  if (!b || !(b.width > 0)) return {};
  const { screen } = require('electron');
  const visible = screen.getAllDisplays().some((d) => {
    const a = d.workArea;
    const w = Math.min(b.x + b.width, a.x + a.width) - Math.max(b.x, a.x);
    const h = Math.min(b.y + b.height, a.y + a.height) - Math.max(b.y, a.y);
    return w >= 120 && h >= 60;
  });
  if (visible) return { x: b.x, y: b.y, width: b.width, height: b.height };
  const a = screen.getPrimaryDisplay().workArea;
  return { width: Math.min(b.width, a.width), height: Math.min(b.height, a.height) };
}
async function restoreWindows() {
  const settings = await readJSON(settingsFile(), {});
  const saved = settings.restoreSession === false ? null : await readJSON(sessionFile(), null);
  // the session of 2.7 and earlier: one window
  let list = !saved ? [] : Array.isArray(saved.windows) ? saved.windows : saved.tabs ? [{ ...saved, main: true }] : [];
  list = list.filter((e) => e && Array.isArray(e.tabs) && e.tabs.length);
  const main = list.find((e) => e.main) || list[0];
  if (!main) { createWindow(); return; }
  const others = list.filter((e) => e !== main);
  // unsaved documents another window will take back; the main window takes the rest
  const claimed = others.flatMap((e) => e.tabs.filter((t) => t.draft).map((t) => t.draft));
  const open = (e, payload) => {
    return createWindow({ payload, alwaysOnTop: !!e.alwaysOnTop, maximize: !!e.maximized, ...placeFor(e) });
  };
  const mainWin = open(main, { restore: main, claimed });
  for (const e of others) open(e, { restore: e });
  if (others.length) mainWin.once('show', () => setTimeout(() => !mainWin.isDestroyed() && mainWin.focus(), 300));
}

// ---------- IPC: windows ----------
ipcMain.handle('win:close-now', async (e, left) => {
  const w = W(e);
  const st = stateOf(w);
  if (!st) return;
  // the last window comes back by itself next time, so of that one only a tab closed by hand is remembered
  if (left && !quitting && windows.size > 1) await closed.push({ kind: 'window', win: w.id, entry: { ...left.session, ...geometry(w.id) }, last: left.tab || null });
  else if (left && left.tab) await closed.push({ kind: 'tab', win: w.id, tab: left.tab });
  st.forceClose = true;
  if (!w.isDestroyed()) w.close();
});

// ---------- Ctrl+Shift+T: closed tabs and windows ----------
const closed = setupClosed({
  read: () => readJSON(closedFile(), []),
  write: (items) => writeJSON(closedFile(), items),
  changed: () => { for (const { win } of windows.values()) if (!win.isDestroyed()) win.webContents.send('closed-state', closed.state()); },
});
const givingBack = new Map(); // request -> done()
let giveBackSeq = 0;
const GIVE_BACK_MS = 5000;
/** the other windows return these unsaved documents: each writes them to their drafts and lets their tabs go */
function askBack(drafts) {
  if (!drafts.length) return Promise.resolve();
  return Promise.all([...windows.values()].filter((st) => st.booted && !st.win.isDestroyed()).map(({ win }) => new Promise((resolve) => {
    const request = ++giveBackSeq;
    const done = () => { givingBack.delete(request); resolve(); };
    givingBack.set(request, done);
    setTimeout(done, GIVE_BACK_MS); // a window that closes or hangs must not block the others
    win.webContents.send('give-back', request, drafts);
  })));
}
async function reopenWindow({ win: before, entry, last }) {
  const drafts = entry.tabs.flatMap((t) => t.draft || []);
  await askBack(drafts);
  closed.forget(drafts);
  const w = createWindow({ payload: { restore: entry, reopened: { last } }, alwaysOnTop: !!entry.alwaysOnTop, maximize: !!entry.maximized, ...placeFor(entry) });
  closed.moveTo(before, w.id);
}
let reopening = Promise.resolve();
ipcMain.handle('win:gave-back', (_e, request) => { givingBack.get(request)?.(); });
ipcMain.handle('closed:tab', (e, tab) => closed.push({ kind: 'tab', win: W(e)?.id ?? null, tab }));
ipcMain.handle('closed:forget', (_e, drafts) => closed.forget(drafts));
ipcMain.handle('closed:reopen', (e) => {
  const asker = W(e);
  reopening = reopening.then(async () => {
    const item = closed.take();
    if (!item) return;
    if (item.kind === 'window') { await reopenWindow(item); return; }
    // a tab goes back to the window it was closed in, while that window is open
    const home = (item.win !== null && windows.get(item.win)?.win) || asker;
    if (!home || home.isDestroyed()) return;
    home.webContents.send('reopen-tab', item.tab);
    if (home !== asker) { if (home.isMinimized()) home.restore(); home.focus(); }
  }).catch((err) => console.error('reopen', err));
  return reopening;
});
function readLogoSync() {
  try { return JSON.parse(fs.readFileSync(path.join(app.getPath('userData'), 'settings.json'), 'utf8')).logo || '08'; } catch { return '08'; }
}
ipcMain.handle('app:set-spellcheck', (e, on) => { const w = W(e); if (w) w.webContents.session.setSpellCheckerEnabled(!!on); });
ipcMain.handle('app:set-logo', (_e, id) => {
  const { nativeImage } = require('electron');
  const img = nativeImage.createFromPath(logoPath(id));
  for (const st of windows.values()) st.win.setIcon(img);
});
ipcMain.handle('win:set-titlebar', (e, o) => {
  const w = W(e);
  if (!w || process.platform !== 'win32' || !o) return;
  const hex = (c) => (/^#[0-9a-f]{6}$/i.test(c || '') ? c : null);
  const color = hex(o.color), symbolColor = hex(o.symbolColor);
  if (!color || !symbolColor) return;
  try { w.setTitleBarOverlay({ color, symbolColor, height: TITLEBAR_H }); w.setBackgroundColor(color); } catch { /* window without an overlay */ }
});
ipcMain.handle('win:set-title', (e, t) => { const w = W(e); if (w) w.setTitle(t); });
ipcMain.handle('win:devtools', (e) => { const w = W(e); w && w.webContents.toggleDevTools(); });
ipcMain.handle('win:fullscreen', (e) => { const w = W(e); w && w.setFullScreen(!w.isFullScreen()); });
ipcMain.handle('win:find', (e, text, opts) => { const w = W(e); if (w && text) w.webContents.findInPage(text, opts || {}); });
ipcMain.handle('win:edit', (e, op) => {
  const w = W(e);
  if (!w) return;
  const wc = w.webContents;
  ({ cut: () => wc.cut(), copy: () => wc.copy(), paste: () => wc.paste(), pastePlain: () => wc.pasteAndMatchStyle() })[op]?.();
});
ipcMain.handle('win:new', () => { createWindow(); });
// move a tab into its own window (optionally always on top), placed where the tab was dropped
ipcMain.handle('win:detach', (e, payload, opts = {}) => {
  const { screen } = require('electron');
  const pt = opts.x != null ? { x: Math.round(opts.x), y: Math.round(opts.y) } : screen.getCursorScreenPoint();
  const width = opts.alwaysOnTop ? 640 : 900;
  const height = opts.alwaysOnTop ? 520 : 680;
  const area = screen.getDisplayNearestPoint(pt).workArea;
  const x = Math.min(Math.max(area.x, pt.x - Math.round(width / 2)), area.x + area.width - width);
  const y = Math.min(Math.max(area.y, pt.y - 20), area.y + area.height - height);
  createWindow({ payload, alwaysOnTop: !!opts.alwaysOnTop, x, y, width, height });
  return true;
});
// send a tab back to the main window
ipcMain.handle('win:to-main', (e, payload) => {
  const main = windows.get(mainId);
  const src = W(e);
  if (!main || (src && main.win.id === src.id)) return false;
  main.win.webContents.send('receive-tab', payload);
  main.win.focus();
  return true;
});
// a window closed while others stay open does not come back next time: its unsaved documents move to one that stays
ipcMain.handle('win:leave-tabs', (e, payload) => {
  const src = W(e);
  if (quitting || !src) return false;
  const heir = src.id === mainId ? [...windows.values()].find(({ win }) => win.id !== src.id) : windows.get(mainId);
  if (!heir || heir.win.isDestroyed()) return false;
  heir.win.webContents.send('receive-tab', payload, null);
  return true;
});
// hand tabs to a given window (a dragged window dropped on its tab bar); `at` is the drop point in that window
ipcMain.handle('win:send-to', (e, targetId, payload, at) => {
  const target = windows.get(targetId);
  if (!target) return false;
  target.win.webContents.send('receive-tab', payload, at || null);
  target.win.focus();
  return true;
});
ipcMain.handle('win:painted', (e) => { const st = stateOf(W(e)); if (st && st.reveal) st.reveal(); });
ipcMain.handle('win:booted', (e) => { const st = stateOf(W(e)); if (st) st.booted = true; });

// ---------- dragging a tab out of a window (Chrome-style) ----------
// While the pointer is held, the dragged window follows it. Over another Fedo window's tab bar it is
// offered to that window; released there, its tabs join that window and the dragged one closes.
let drag = null; // { winId, offX, offY, spawned, payload, hoverId, accept }
function windowAt(pt, exceptId) {
  const hit = (st) => { const b = st.win.getContentBounds(); return pt.x >= b.x && pt.x < b.x + b.width && pt.y >= b.y && pt.y < b.y + b.height; };
  const list = [...windows.values()].filter((st) => st.win.id !== exceptId && !st.win.isDestroyed() && !st.win.isMinimized() && st.win.isVisible());
  return list.find((st) => st.win.id === lastFocusedId && hit(st)) || list.find(hit) || null;
}
function setHover(id, p) {
  const st = windows.get(id);
  if (st && !st.win.isDestroyed()) st.win.webContents.send('tab-drag-hover', p ? { ...p, names: drag ? drag.names : null } : p);
}
/** over another window's tab bar the dragged window gets out of the way, so the tab can be seen landing there */
function fadeDragged(d, hidden) {
  const st = d && windows.get(d.winId);
  if (!st || st.win.isDestroyed() || d.faded === hidden) return;
  d.faded = hidden;
  try { st.win.setOpacity(hidden ? 0 : 1); } catch { /* not supported here */ }
}
const nameOf = (p) => (p && (p.title || (p.path ? path.basename(p.path) : ''))) || '';
// The dragged window follows the pointer by itself (the cursor position is polled), because the window
// that started the drag can lose the pointer as soon as a new window appears. Whichever window then sees the
// button go up (the new window sits under the pointer) reports the end of the drag.
function startDrag(d) {
  stopDrag();
  const { screen } = require('electron');
  drag = d;
  let last = null;
  d.timer = setInterval(() => {
    if (drag !== d) return;
    const p = screen.getCursorScreenPoint();
    if (last && last.x === p.x && last.y === p.y) return;
    last = p;
    dragMoveTo(p.x, p.y);
  }, 16);
}
function stopDrag() {
  if (drag && drag.timer) clearInterval(drag.timer);
}
function dragMoveTo(sx, sy) {
  if (!drag) return;
  const st = windows.get(drag.winId);
  if (!st || st.win.isDestroyed()) { stopDrag(); drag = null; return; }
  st.win.setPosition(Math.round(sx - drag.offX), Math.round(sy - drag.offY));
  const target = windowAt({ x: sx, y: sy }, drag.winId);
  const id = target ? target.win.id : null;
  if (drag.hoverId && drag.hoverId !== id) { setHover(drag.hoverId, null); drag.accept = false; fadeDragged(drag, false); }
  drag.hoverId = id;
  if (target) { const b = target.win.getContentBounds(); setHover(id, { x: sx - b.x, y: sy - b.y }); }
}
ipcMain.handle('tab:drag-detach', (e, payload, o = {}) => {
  const { screen } = require('electron');
  const pt = { x: Math.round(o.x), y: Math.round(o.y) };
  const width = 900, height = 680;
  // put the new window's (only) tab under the pointer
  const offX = o.vertical ? 126 : width - 276;
  const offY = o.vertical ? 79 : Math.round(TITLEBAR_H / 2);
  const area = screen.getDisplayNearestPoint(pt).workArea;
  const x = Math.round(pt.x - offX), y = Math.max(area.y, Math.round(pt.y - offY));
  const win = createWindow({ payload, x, y, width, height, inactive: true });
  startDrag({ winId: win.id, offX, offY, spawned: true, payload, hoverId: null, accept: false, names: (payload || []).map(nameOf) });
  return true;
});
ipcMain.on('tab:drag-self', (e, pt) => {
  const w = W(e);
  if (!w) return;
  let offX = Math.round(pt.x);
  const offY = Math.round(pt.y);
  if (w.isMaximized()) {
    const before = w.getBounds().width;
    w.unmaximize();
    offX = Math.round(offX * (w.getBounds().width / before));
  }
  startDrag({ winId: w.id, offX, offY, spawned: false, payload: null, hoverId: null, accept: false, names: Array.isArray(pt.names) ? pt.names.map(String) : null });
});
ipcMain.on('tab:drag-move', (_e, sx, sy) => dragMoveTo(sx, sy));
ipcMain.on('tab:hover-accept', (e, ok) => {
  const w = W(e);
  if (drag && w && w.id === drag.hoverId) { drag.accept = !!ok; fadeDragged(drag, !!ok); }
});
ipcMain.on('tab:drag-end', (_e, sx, sy) => {
  const d = drag;
  if (!d) return;
  stopDrag();
  drag = null;
  for (const w of windows.values()) if (!w.win.isDestroyed()) w.win.webContents.send('tab-drag-done');
  if (d.hoverId) setHover(d.hoverId, null);
  const st = windows.get(d.winId);
  if (!st || st.win.isDestroyed()) return;
  const target = d.hoverId && d.accept ? windows.get(d.hoverId) : null;
  if (!target) {
    fadeDragged(d, false);
    if (st.reveal) st.reveal();
    if (!st.win.isVisible()) st.win.show();
    st.win.webContents.setBackgroundThrottling(true);
    st.win.focus();
    st.win.webContents.invalidate();
    return;
  }
  const b = target.win.getContentBounds();
  const at = { x: sx - b.x, y: sy - b.y };
  if (d.spawned && !st.booted) {
    // the new window has not finished opening its tab yet: give the tab straight to the target
    target.win.webContents.send('receive-tab', d.payload, at);
    st.forceClose = true;
    st.win.destroy();
  } else {
    st.win.webContents.send('merge-into', { target: target.win.id, at });
  }
  target.win.focus();
});

ipcMain.handle('win:set-on-top', (e, on) => { const w = W(e); if (!w) return false; w.setAlwaysOnTop(!!on, 'floating'); return w.isAlwaysOnTop(); });
ipcMain.handle('win:info', (e) => { const w = W(e); const st = stateOf(w); return { role: st ? st.role : 'main', alwaysOnTop: w ? w.isAlwaysOnTop() : false, count: windows.size }; });
async function isEnUi() {
  const s = await readJSON(settingsFile(), {});
  return s && s.uiLang === 'en';
}
ipcMain.handle('file:pick-image', async (e, docPath) => {
  const en = await isEnUi();
  const r = await dialog.showOpenDialog(W(e), { properties: ['openFile'], filters: [{ name: en ? 'Images' : 'تصویر', extensions: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'avif'] }] });
  if (r.canceled) return null;
  const src = r.filePaths[0];
  if (!docPath) return { absolute: src };
  const docDir = path.dirname(docPath);
  const rel = path.relative(docDir, src);
  // images already near the document are referenced in place; others are copied into ./assets
  if (!rel.startsWith('..') && !path.isAbsolute(rel)) return { relative: rel.split(path.sep).join('/') };
  const dir = path.join(docDir, 'assets');
  await fsp.mkdir(dir, { recursive: true });
  let name = path.basename(src);
  if (fs.existsSync(path.join(dir, name))) name = `${path.basename(name, path.extname(name))}-${Date.now()}${path.extname(name)}`;
  await fsp.copyFile(src, path.join(dir, name));
  return { relative: `assets/${name}` };
});
ipcMain.handle('win:stop-find', (e) => { const w = W(e); w && w.webContents.stopFindInPage('keepSelection'); });
ipcMain.handle('win:zoom', (e, delta) => {
  const w = W(e);
  if (!w) return;
  const wc = w.webContents;
  wc.setZoomLevel(delta === 0 ? 0 : wc.getZoomLevel() + delta);
});

// ---------- IPC: files ----------
const mdFilters = (en) => [
  { name: 'Markdown', extensions: ['md', 'markdown', 'mdown', 'mkd', 'txt'] },
  { name: en ? 'All files' : 'همه‌ی فایل‌ها', extensions: ['*'] },
];

ipcMain.handle('file:open-dialog', async (e) => {
  const r = await dialog.showOpenDialog(W(e), { properties: ['openFile', 'multiSelections'], filters: mdFilters(await isEnUi()) });
  return r.canceled ? [] : r.filePaths;
});
ipcMain.handle('file:open-folder-dialog', async (e) => {
  const r = await dialog.showOpenDialog(W(e), { properties: ['openDirectory'] });
  return r.canceled ? null : r.filePaths[0];
});
ipcMain.handle('file:save-dialog', async (e, suggested) => {
  const en = await isEnUi();
  const r = await dialog.showSaveDialog(W(e), { defaultPath: suggested || (en ? 'Untitled.md' : 'بدون عنوان.md'), filters: mdFilters(en) });
  return r.canceled ? null : r.filePath;
});
ipcMain.handle('file:read', async (_e, p) => {
  const text = readText(await fsp.readFile(p));
  const st = await fsp.stat(p);
  return { ...text, mtime: st.mtimeMs };
});
ipcMain.handle('file:write', async (_e, p, content) => {
  await fsp.mkdir(path.dirname(p), { recursive: true });
  await fsp.writeFile(p, content, 'utf8');
  const st = await fsp.stat(p);
  return { mtime: st.mtimeMs };
});
// rename a file in place; refuses to overwrite another file
ipcMain.handle('file:rename', async (_e, from, to) => {
  try {
    const same = path.resolve(from).toLowerCase() === path.resolve(to).toLowerCase();
    if (!same && fs.existsSync(to)) return { ok: false, exists: true };
    await fsp.rename(from, to);
    return { ok: true };
  } catch (err) { return { ok: false, error: err.message }; }
});
ipcMain.handle('file:stat', async (_e, p) => {
  try { const st = await fsp.stat(p); return { mtime: st.mtimeMs, size: st.size, exists: true }; } catch { return { exists: false }; }
});
// a zip to send a document together with its pictures: entries are { name, text } or { name, path [, remove] }
ipcMain.handle('file:make-zip', async (_e, out, entries) => {
  const { zipSync, strToU8 } = require('fflate');
  const files = {};
  const done = [];
  try {
    for (const en of entries || []) {
      const name = String(en.name || '').replace(/\\/g, '/').replace(/^\/+/, '');
      if (!name || name.includes('..')) continue;
      if (typeof en.text === 'string') files[name] = [strToU8(en.text), { level: 6 }];
      else if (en.path) {
        try {
          files[name] = [new Uint8Array(await fsp.readFile(en.path)), { level: 0 }]; // pictures are compressed already
          if (en.remove) done.push(en.path);
        } catch { /* a picture that vanished: the zip is made without it */ }
      }
    }
    const buf = zipSync(files);
    await fsp.writeFile(out, buf);
    return { ok: true, size: buf.length };
  } catch (err) {
    return { ok: false, error: err.message };
  } finally {
    for (const p of done) fsp.unlink(p).catch(() => {});
  }
});
ipcMain.handle('shell:open-url', (_e, url) => { if (/^(https?:|mailto:)/i.test(url)) shell.openExternal(url); });
const drafts = setupDrafts({ ipcMain, folder: () => path.join(userDir(), 'drafts'), trailFolders: () => [historyRoot(), path.join(userDir(), 'ai-marks')] });
// paths built in the page mix / and \\ ; Explorer needs them normalised. Reports whether the file is there.
ipcMain.handle('file:reveal', (_e, p) => {
  const n = path.normalize(String(p || ''));
  if (!n || !fs.existsSync(n)) return false;
  shell.showItemInFolder(n);
  return true;
});
// «save as» into another folder: the document's pictures written as relative paths (assets/x.png)
// are copied along, or they would point at nothing next to the new file (#39). Existing files are kept.
ipcMain.handle('file:copy-relative', async (_e, fromDir, toDir, rels) => {
  let copied = 0;
  const missing = [];
  const root = path.resolve(toDir);
  for (const rel of rels || []) {
    const src = path.resolve(fromDir, rel), dst = path.resolve(toDir, rel);
    if (!dst.startsWith(root + path.sep)) continue; // never outside the new folder (../ paths)
    try {
      if (fs.existsSync(dst)) continue;
      if (!fs.existsSync(src)) { missing.push(rel); continue; }
      await fsp.mkdir(path.dirname(dst), { recursive: true });
      await fsp.copyFile(src, dst);
      copied++;
    } catch { missing.push(rel); }
  }
  return { copied, missing };
});
// a picture pasted before the document had a file waits in Fedo's own folder. On saving it gets a copy in assets/ beside
// the document, and the text points there. The first one stays: drafts, history and closed tabs may still show it.
ipcMain.handle('file:settle-images', async (_e, docPath, md) => {
  const store = path.join(userDir(), 'images');
  const content = await settle(String(md), { images: [], store, folder: path.dirname(docPath) }).catch(() => String(md));
  return { content, left: [...picturesOf(content, null).keys()].filter((file) => path.dirname(file) === store).length };
});
// selection translator: Google Translate's public endpoint (no key). Runs here, not in the page, so the
// request uses Electron's network stack and with it the system proxy / VPN.
ipcMain.handle('translate:text', async (_e, text, sl, tl) => {
  text = String(text || '').slice(0, 5000);
  if (!text.trim()) return { ok: false, error: 'empty' };
  const u = new URL('https://translate.googleapis.com/translate_a/single');
  for (const [k, v] of [['client', 'gtx'], ['sl', sl || 'auto'], ['tl', tl || 'fa'], ['hl', 'fa'], ['dt', 't'], ['dt', 'bd'], ['dj', '1'], ['ie', 'UTF-8'], ['oe', 'UTF-8']]) u.searchParams.append(k, v);
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), 15000);
  try {
    // long text goes in the body, so the address never gets too long
    const res = await net.fetch(u.toString(), {
      method: 'POST', signal: ac.signal,
      headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
      body: 'q=' + encodeURIComponent(text),
    });
    if (!res.ok) return { ok: false, error: 'HTTP ' + res.status };
    const j = await res.json();
    const out = (j.sentences || []).map((x) => x.trans || '').join('');
    const alts = [];
    for (const d of j.dict || []) for (const term of d.terms || []) if (!alts.includes(term)) alts.push(term);
    return { ok: !!out, text: out, src: j.src || null, alts };
  } catch (e) {
    return { ok: false, offline: true, error: String(e && e.message || e) };
  } finally { clearTimeout(timer); }
});
// spoken audio (MP3) of a short piece of text, for the translator's listen button
ipcMain.handle('translate:speech', async (_e, text, lang) => {
  text = String(text || '').slice(0, 200);
  if (!text.trim()) return null;
  const u = new URL('https://translate.googleapis.com/translate_tts');
  for (const [k, v] of [['client', 'gtx'], ['ie', 'UTF-8'], ['tl', String(lang || 'en')], ['q', text]]) u.searchParams.append(k, v);
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), 10000);
  try {
    const res = await net.fetch(u.toString(), { signal: ac.signal });
    if (!res.ok) return null;
    const buf = new Uint8Array(await res.arrayBuffer());
    return buf.length ? buf : null;
  } catch {
    return null;
  } finally { clearTimeout(timer); }
});
// put the file itself on the clipboard, so it can be pasted into Explorer, Telegram, an email…
async function putFileOnClipboard(p) {
  try { await fsp.access(p); } catch { return false; }
  const { execFile } = require('child_process');
  const run = (cmd, args, env) => new Promise((res) => execFile(cmd, args, { windowsHide: true, timeout: 15000, env: { ...process.env, ...env } }, (err) => res(!err)));
  if (process.platform === 'win32') {
    // the path travels in an environment variable, so no quoting can break the command
    return run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', 'Set-Clipboard -LiteralPath $env:FEDO_COPY_PATH'], { FEDO_COPY_PATH: p });
  }
  if (process.platform === 'darwin') {
    return run('osascript', ['-e', 'on run argv', '-e', 'set the clipboard to (POSIX file (item 1 of argv))', '-e', 'end run', p]);
  }
  return false;
}
ipcMain.handle('file:copy-to-clipboard', (_e, p) => putFileOnClipboard(p));
// a document as it stands on screen, as a file under its own name: copying never needs a save first.
// The clipboard only points at the file, so it stays for a while and goes at a later start.
const copiesDir = () => path.join(app.getPath('temp'), 'Fedo copies');
const COPY_KEPT = 2 * 24 * 60 * 60 * 1000;
ipcMain.handle('file:copy-text-to-clipboard', async (_e, name, content) => {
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
ipcMain.handle('file:open-external', (_e, p, options) => openFile(shell, p, options));

// pasted / dropped images are saved next to the document in ./assets
ipcMain.handle('file:save-image', async (_e, docPath, name, bytes) => {
  const ext = (path.extname(name) || '.png').toLowerCase();
  const base = path.basename(name, path.extname(name)).replace(/[^\w؀-ۿ-]+/g, '-').slice(0, 40) || 'image';
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const fileName = `${base}-${stamp}${ext}`;
  if (docPath) {
    const dir = path.join(path.dirname(docPath), 'assets');
    await fsp.mkdir(dir, { recursive: true });
    await fsp.writeFile(path.join(dir, fileName), Buffer.from(bytes));
    return { relative: `assets/${fileName}` };
  }
  const dir = path.join(userDir(), 'images');
  await fsp.mkdir(dir, { recursive: true });
  const abs = path.join(dir, fileName);
  await fsp.writeFile(abs, Buffer.from(bytes));
  return { absolute: abs };
});

// image editor: read an image, save the edited copy next to the original, fetch a web image
ipcMain.handle('image:read', async (_e, p) => new Uint8Array(await fsp.readFile(p)));
ipcMain.handle('image:save-edited', async (_e, original, ext, bytes) => {
  const dir = path.dirname(original);
  // editing an edited copy again gives lake-edited-2, not lake-edited-edited
  const stem = path.basename(original, path.extname(original)).replace(/-edited(-\d+)?$/, '');
  const dot = '.' + String(ext || 'png').replace(/^\./, '').toLowerCase();
  let name = `${stem}-edited${dot}`;
  for (let i = 2; fs.existsSync(path.join(dir, name)); i++) name = `${stem}-edited-${i}${dot}`;
  await fsp.writeFile(path.join(dir, name), Buffer.from(bytes));
  return { name, absolute: path.join(dir, name) };
});
ipcMain.handle('image:fetch', async (_e, url) => {
  const r = await net.fetch(url);
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return { bytes: new Uint8Array(await r.arrayBuffer()), type: r.headers.get('content-type') || '' };
});

// folder tree (markdown files only, sensible depth)
const SKIP = new Set(['node_modules', '.git', '.svn', '.hg', '.idea', '.vscode', '__pycache__']);
async function walk(dir, depth) {
  let entries;
  try { entries = await fsp.readdir(dir, { withFileTypes: true }); } catch { return []; }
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
ipcMain.handle('file:tree', async (_e, dir) => walk(dir, 6));

// external change watching
const watchers = new Map(); // path -> { w, users: Set<webContents id> }
ipcMain.handle('file:watch', (e, p) => {
  const cur = watchers.get(p);
  if (cur) { cur.users.add(e.sender.id); return; }
  try {
    let t = null;
    const w = fs.watch(p, () => {
      clearTimeout(t);
      t = setTimeout(() => { for (const st of windows.values()) if (!st.win.isDestroyed()) st.win.webContents.send('file-changed', p); }, 300);
    });
    watchers.set(p, { w, users: new Set([e.sender.id]) });
  } catch {}
});
ipcMain.handle('file:unwatch', (e, p) => {
  const cur = watchers.get(p);
  if (!cur) return;
  cur.users.delete(e.sender.id);
  if (!cur.users.size) { cur.w.close(); watchers.delete(p); }
});

// ---------- Fedora (AI assistant) ----------
require('./ai').setup({ ipcMain, net, safeStorage, app });

// ---------- «Save to Telegram» ----------
function startTelegram() {
  telegram = require('./telegram').setup({
    ipcMain, BrowserWindow, net, safeStorage, app, shell, clipboard, autoUpdater,
    broadcast: (channel, payload) => { for (const { win } of windows.values()) if (!win.isDestroyed()) win.webContents.send(channel, payload); },
    notify: (payload) => { const w = targetWindow(); if (w && !w.isDestroyed()) w.webContents.send('tg-notice', payload); },
    draftPath: (id) => drafts.fileOf(id, '.md'),
    apiBase: app.isPackaged ? undefined : process.env.FEDO_TELEGRAM_API,
  });
}

// ---------- IPC: version history ----------
// layout: userData/history/<key>/index.json + <id>.md
const MAX_VERSIONS = 300;
async function histIndex(p) {
  const dir = path.join(historyRoot(), keyFor(p));
  const idx = await readJSON(path.join(dir, 'index.json'), { path: p, versions: [] });
  return { dir, idx };
}
ipcMain.handle('history:list', async (_e, p) => {
  const { idx } = await histIndex(p);
  return idx.versions.slice().reverse();
});
ipcMain.handle('history:add', async (_e, p, content, kind, label) => {
  const { dir, idx } = await histIndex(p);
  const hash = crypto.createHash('sha1').update(content).digest('hex');
  const last = idx.versions[idx.versions.length - 1];
  if (last && last.hash === hash) {
    if (label && !last.label) { last.label = label; await writeJSON(path.join(dir, 'index.json'), idx); }
    return { skipped: true, id: last.id };
  }
  const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  await fsp.mkdir(dir, { recursive: true });
  await fsp.writeFile(path.join(dir, id + '.md'), content, 'utf8');
  idx.path = p;
  idx.versions.push({ id, time: Date.now(), kind, label: label || '', size: content.length, hash });
  // prune oldest unlabeled versions
  while (idx.versions.length > MAX_VERSIONS) {
    const i = idx.versions.findIndex((v) => !v.label);
    if (i < 0) break;
    const [old] = idx.versions.splice(i, 1);
    fsp.unlink(path.join(dir, old.id + '.md')).catch(() => {});
  }
  await writeJSON(path.join(dir, 'index.json'), idx);
  return { id };
});
ipcMain.handle('history:read', async (_e, p, id) => {
  const { dir } = await histIndex(p);
  return fsp.readFile(path.join(dir, id + '.md'), 'utf8');
});
ipcMain.handle('history:label', async (_e, p, id, label) => {
  const { dir, idx } = await histIndex(p);
  const v = idx.versions.find((x) => x.id === id);
  if (v) { v.label = label; await writeJSON(path.join(dir, 'index.json'), idx); }
});
ipcMain.handle('history:delete', async (_e, p, id) => {
  const { dir, idx } = await histIndex(p);
  idx.versions = idx.versions.filter((x) => x.id !== id);
  await writeJSON(path.join(dir, 'index.json'), idx);
  fsp.unlink(path.join(dir, id + '.md')).catch(() => {});
});
// keep history when a file is renamed via "save as", and when a document that had no file gets one
ipcMain.handle('history:move', async (_e, from, to) => {
  const a = path.join(historyRoot(), keyFor(from));
  const b = path.join(historyRoot(), keyFor(to));
  if (a === b || !fs.existsSync(a)) return;
  const own = hasOwnName(from); // nobody else needs what is kept under its own name
  const known = await readJSON(path.join(b, 'index.json'), null);
  if (known && !own) return;
  await fsp.cp(a, b, { recursive: true, filter: (file) => !known || path.basename(file) !== 'index.json' });
  const moved = await readJSON(path.join(a, 'index.json'), { versions: [] });
  const versions = [...(known ? known.versions : []), ...moved.versions].sort((x, y) => x.time - y.time);
  await writeJSON(path.join(b, 'index.json'), { path: to, versions });
  if (own) await fsp.rm(a, { recursive: true, force: true });
});

// ---------- IPC: settings, session, themes ----------
setupSettings({ ipcMain, windows: () => BrowserWindow.getAllWindows(), read: (otherwise) => readJSON(settingsFile(), otherwise), write: (settings) => writeJSON(settingsFile(), settings) });
ipcMain.handle('app:reload-windows', (e) => {
  for (const w of BrowserWindow.getAllWindows()) {
    if (!w.isDestroyed() && w.webContents !== e.sender) w.webContents.send('ui-lang-changed');
  }
});
ipcMain.handle('session:get', () => readJSON(sessionFile(), null));
ipcMain.handle('session:set', (e, s) => {
  const w = W(e);
  if (!w || !s) return;
  winSessions.set(w.id, { tabs: s.tabs || [], active: s.active || null, groups: s.groups || [], split: s.split || null });
  return writeSession();
});
ipcMain.handle('themes:custom', async () => {
  const out = [];
  try {
    for (const f of await fsp.readdir(themesDir())) {
      if (f.endsWith('.css')) out.push({ id: 'custom:' + f, name: path.basename(f, '.css'), css: await fsp.readFile(path.join(themesDir(), f), 'utf8') });
    }
  } catch {}
  return out;
});
ipcMain.handle('themes:open-folder', () => shell.openPath(themesDir()));

// ---------- IPC: export ----------
ipcMain.handle('export:html', async (e, html, suggested, directPath) => {
  const r = directPath ? { canceled: false, filePath: directPath } : await dialog.showSaveDialog(W(e), { defaultPath: suggested, filters: [{ name: 'HTML', extensions: ['html'] }] });
  if (r.canceled) return null;
  await fsp.writeFile(r.filePath, html, 'utf8');
  return r.filePath;
});
ipcMain.handle('export:pdf', async (e, html, suggested, baseDir, layout, directPath) => {
  const r = directPath ? { canceled: false, filePath: directPath } : await dialog.showSaveDialog(W(e), { defaultPath: suggested, filters: [{ name: 'PDF', extensions: ['pdf'] }] });
  if (r.canceled) return null;
  const tmp = path.join(baseDir || app.getPath('temp'), `.fedo-print-${Date.now()}.html`);
  await fsp.writeFile(tmp, html, 'utf8');
  // A4 width at 96 dpi, so the layout we measure is exactly the layout that gets printed
  const A4_W_IN = 8.27;
  const pw = new BrowserWindow({ show: false, width: Math.round(A4_W_IN * 96), height: 1100, useContentSize: true, webPreferences: { offscreen: true } });
  try {
    await pw.loadFile(tmp);
    await pw.webContents.executeJavaScript('document.fonts.ready.then(() => true)');
    await new Promise((res) => setTimeout(res, 300));
    // the page's own padding (repeated on every page) is the margin, so a coloured sheet reaches the paper's edges
    let opts = { printBackground: true, pageSize: 'A4', margins: { marginType: 'none' } };
    if (layout === 'continuous') {
      // one long page: A4 wide, as tall as the content (PDF pages can't exceed 200 inches)
      await pw.webContents.executeJavaScript("document.documentElement.classList.add('continuous')");
      // measure with print styles and no scrollbar, i.e. the exact layout the PDF will use
      const dbg = pw.webContents.debugger;
      try { dbg.attach('1.3'); await dbg.sendCommand('Emulation.setEmulatedMedia', { media: 'print' }); } catch {}
      await new Promise((res) => setTimeout(res, 150));
      const px = await pw.webContents.executeJavaScript(`(() => {
        const d = document.documentElement, b = document.body;
        const last = b.lastElementChild ? b.lastElementChild.getBoundingClientRect().bottom + window.scrollY : 0;
        return Math.ceil(Math.max(d.scrollHeight, b.scrollHeight, last));
      })()`);
      try { dbg.detach(); } catch {}
      let h = Math.min(200, Math.max(2, (px + 24) / 96));
      opts = { printBackground: true, pageSize: { width: A4_W_IN, height: h }, margins: { marginType: 'none' }, preferCSSPageSize: false };
      // print, and if anything spilled onto a second page, grow the page a little and print again
      let pdf;
      for (let i = 0; i < 8; i++) {
        pdf = await pw.webContents.printToPDF(opts);
        const pages = (pdf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) || []).length;
        if (pages <= 1 || h >= 200) break;
        h = Math.min(200, h * (1 + 0.06 * Math.min(pages - 1, 5)) + 0.25);
        opts.pageSize = { width: A4_W_IN, height: h };
      }
      await fsp.writeFile(r.filePath, pdf);
      return r.filePath;
    }
    const pdf = await pw.webContents.printToPDF(opts);
    await fsp.writeFile(r.filePath, pdf);
  } finally {
    pw.destroy();
    fsp.unlink(tmp).catch(() => {});
  }
  return r.filePath;
});

require('./creator-photo').setupCreatorPhoto({ ipcMain, net, folder: userDir });
ipcMain.handle('app:info', () => ({ version: app.getVersion(), userData: userDir(), platform: process.platform, documents: app.getPath('documents'), desktop: app.getPath('desktop') }));
