// Makes Fedo's windows.
const path = require('path');
const { logoPath, savedLogo } = require('./app-logo');
const { followKeyboard } = require('./keyboard-language');
const { keepAnswering } = require('./page-crash');
const { followDisplay } = require('./taskbar-display');

const TITLEBAR_H = 52;

/**
 * @typedef {Partial<Electron.Rectangle> & {
 *   payload?: import('./window-list').Payload, alwaysOnTop?: boolean, maximize?: boolean, inactive?: boolean,
 * }} NewWindow `inactive`: torn off by dragging, so it must not take the focus
 * @typedef {(opts?: NewWindow) => Electron.BrowserWindow} CreateWindow
 * @param {{
 *   BrowserWindow: typeof Electron.BrowserWindow, dialog: Electron.Dialog, shell: Electron.Shell,
 *   list: import('./window-list').WindowList, session: ReturnType<typeof import('./window-session').setupWindowSession>,
 *   isEnglish: () => Promise<boolean>, settingsFile: () => string, closed: (what: { pageId: number, last: boolean }) => void,
 * }} parts `closed`: a window is gone, `last` with no other left
 * @returns {CreateWindow}
 */
function windowMaker({ BrowserWindow, dialog, shell, list, session, isEnglish, settingsFile, closed }) {
  /** @param {NewWindow} [opts] @returns {Electron.BrowserWindow} */
  function createWindow(opts = {}) {
    const role = list.nextRole();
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
      // macOS: the same, with its three round buttons over the left end, in the middle of the bar's height
      ...(process.platform === 'darwin' ? { titleBarStyle: 'hidden', titleBarOverlay: { height: TITLEBAR_H }, trafficLightPosition: { x: 18, y: 19 } } : {}),
      alwaysOnTop: !!opts.alwaysOnTop,
      // hidden until the page has its theme on (see 'win:painted'), so it never flashes the default look;
      // a window torn off by dragging appears at once, without taking focus, so the drag keeps going
      show: false,
      icon: logoPath(savedLogo(settingsFile())),
      webPreferences: {
        preload: path.join(__dirname, 'preload.js'),
        contextIsolation: true,
        nodeIntegration: false,
        spellcheck: true,
        // a window torn off by dragging is never the focused one while it opens: don't let Chromium hold back its painting
        backgroundThrottling: !opts.inactive,
      },
    });
    /** @type {import('./window-list').WindowState} */
    const st = { win, ready: false, pending: [], payload: opts.payload || null, role, forceClose: false };
    list.add(st);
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

    const ses = win.webContents.session;
    ses.setSpellCheckerLanguages(['en-US']);
    ses.setSpellCheckerEnabled(false);
    // allow reading the list of installed fonts (font picker) and the clipboard
    const ALLOWED = new Set(['local-fonts', 'clipboard-read', 'clipboard-sanitized-write', 'fullscreen']);
    ses.setPermissionRequestHandler((_wc, perm, cb) => cb(ALLOWED.has(perm)));
    ses.setPermissionCheckHandler((_wc, perm) => ALLOWED.has(perm));

    if (process.env.VITE_DEV_URL) win.loadURL(process.env.VITE_DEV_URL);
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

    const page = keepAnswering({ win, dialog, isEnglish, isQuitting: session.isQuitting, lost: () => { st.lost = true; } });
    win.on('close', (e) => {
      if (st.forceClose) return;
      if (page.isGone()) { st.lost = true; return; }
      e.preventDefault();
      win.webContents.send('request-close');
      page.checkAnswering();
    });
    // remember where the window is, so it comes back in the same place
    const { id } = win;
    const moved = () => { session.moved(id); };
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
    followKeyboard(win);
    // Windows is shutting down or restarting: every window is closing, none of them "by hand"
    win.on('query-session-end', () => session.markQuitting());
    win.on('session-end', () => session.markQuitting());
    const pageId = win.webContents.id;
    win.on('closed', () => {
      list.remove(id);
      closed({ pageId, last: !list.windows.size });
      // closed by hand while other windows stay open: it is not brought back next time. One whose page was gone could not
      // put its documents away, so it is.
      if (!session.isQuitting() && !st.lost && list.windows.size > 0) session.forget(id);
      list.handOver(id);
    });
    win.webContents.on('did-start-loading', () => { st.ready = false; });
    return win;
  }
  return createWindow;
}

module.exports = { TITLEBAR_H, windowMaker };
