// The menu bar of macOS. Windows and Linux have none: there Fedo's own menu does it all.
// Without the Edit menu ⌘C, ⌘V and ⌘Q do nothing on a Mac: the system gives those keys to the menu, not to the page.

/**
 * @typedef {Electron.MenuItemConstructorOptions} Item
 * @typedef {'shift' | 'alt'} Extra
 * @typedef {{ keyCode: string, modifiers: ('meta' | Extra)[] }} Keys
 */

/** @param {Keys} keys the way Electron writes a shortcut */
const acceleratorOf = ({ keyCode, modifiers }) => [...modifiers.map((name) => ({ meta: 'Command', shift: 'Shift', alt: 'Alt' })[name]), keyCode].join('+');

/**
 * Fedo's own commands press their shortcut in the page, which already knows them all. When the key itself is pressed the
 * page gets it first and the menu stays out of it.
 * @param {{ en: boolean, press: (keys: Keys) => void }} parts
 * @returns {Item[]}
 */
function menuTemplate({ en, press }) {
  /** @param {string} fa @param {string} english */
  const name = (fa, english) => (en ? english : fa);
  /** @param {string} label @param {string} keyCode @param {Extra[]} extra @returns {Item} */
  const command = (label, keyCode, ...extra) => {
    /** @type {Keys} */
    const keys = { keyCode, modifiers: [...extra, 'meta'] };
    return { label, accelerator: acceleratorOf(keys), click: () => { press(keys); } };
  };
  /** @type {Item} */
  const line = { type: 'separator' };
  return [
    { label: 'Fedo', submenu: [
      { role: 'about', label: name('درباره‌ی Fedo', 'About Fedo') },
      line,
      command(name('تنظیمات…', 'Settings…'), ','),
      line,
      { role: 'services', label: name('سرویس‌ها', 'Services') },
      line,
      { role: 'hide', label: name('پنهان کردن Fedo', 'Hide Fedo') },
      { role: 'hideOthers', label: name('پنهان کردن بقیه', 'Hide Others') },
      { role: 'unhide', label: name('نمایش همه', 'Show All') },
      line,
      { role: 'quit', label: name('بستن Fedo', 'Quit Fedo') },
    ] },
    { label: name('فایل', 'File'), submenu: [
      command(name('سند تازه', 'New Document'), 'T'),
      command(name('پنجره‌ی تازه', 'New Window'), 'N'),
      line,
      command(name('باز کردن…', 'Open…'), 'O'),
      command(name('باز کردن پوشه…', 'Open Folder…'), 'O', 'shift'),
      command(name('بازکردن تب یا پنجره‌ی بسته‌شده', 'Reopen Closed Tab or Window'), 'T', 'shift'),
      line,
      command(name('بستن تب', 'Close Tab'), 'W'),
      command(name('ذخیره', 'Save'), 'S'),
      command(name('ذخیره با نام…', 'Save As…'), 'S', 'shift'),
      command(name('ذخیره‌ی همه', 'Save All'), 'S', 'alt'),
    ] },
    { label: name('ویرایش', 'Edit'), submenu: [
      { role: 'undo', label: name('برگرداندن', 'Undo') },
      { role: 'redo', label: name('انجام دوباره', 'Redo') },
      line,
      { role: 'cut', label: name('برش', 'Cut') },
      { role: 'copy', label: name('کپی', 'Copy') },
      { role: 'paste', label: name('چسباندن', 'Paste') },
      { role: 'pasteAndMatchStyle', label: name('چسباندن متن ساده', 'Paste as Plain Text'), accelerator: 'Shift+Command+V' },
      { role: 'selectAll', label: name('انتخاب همه', 'Select All') },
      line,
      command(name('جستجو', 'Find'), 'F'),
      command(name('جایگزینی', 'Replace'), 'F', 'alt'),
    ] },
    { label: name('نما', 'View'), submenu: [
      command(name('نوار کناری', 'Sidebar'), 'L', 'shift'),
      command(name('کد منبع', 'Source Code'), '/'),
      command(name('تاریخچه‌ی نسخه‌ها', 'Version History'), 'H', 'shift'),
      line,
      command(name('اندازه‌ی واقعی', 'Actual Size'), '0'),
      command(name('بزرگ‌نمایی', 'Zoom In'), '='),
      command(name('کوچک‌نمایی', 'Zoom Out'), '-'),
      line,
      { role: 'togglefullscreen', label: name('تمام‌صفحه', 'Full Screen') },
    ] },
    { role: 'window', label: name('پنجره', 'Window'), submenu: [
      { role: 'minimize', label: name('کوچک کردن', 'Minimize') },
      { role: 'zoom', label: name('بزرگ کردن', 'Zoom') },
      line,
      { role: 'front', label: name('آوردن همه به جلو', 'Bring All to Front') },
    ] },
  ];
}

/**
 * @param {{
 *   Menu: Pick<typeof Electron.Menu, 'buildFromTemplate' | 'setApplicationMenu'>,
 *   isEnglish: () => Promise<boolean>, targetWindow: () => Electron.BrowserWindow | null,
 * }} parts
 * @returns {{ refresh: () => Promise<void> }} `refresh` draws the menu again, in the language Fedo has now
 */
function setupAppMenu({ Menu, isEnglish, targetWindow }) {
  if (process.platform !== 'darwin') {
    Menu.setApplicationMenu(null);
    return { refresh: async () => {} };
  }
  /** @type {boolean | null} */
  let shown = null;
  /** @param {Keys} keys */
  const press = (keys) => {
    const win = targetWindow();
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.webContents.sendInputEvent({ type: 'keyDown', ...keys });
    win.webContents.sendInputEvent({ type: 'keyUp', ...keys });
  };
  async function refresh() {
    const en = await isEnglish();
    if (en === shown) return;
    shown = en;
    Menu.setApplicationMenu(Menu.buildFromTemplate(menuTemplate({ en, press })));
  }
  return { refresh };
}

module.exports = { menuTemplate, setupAppMenu };
