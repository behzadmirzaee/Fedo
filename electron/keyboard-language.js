// The keyboard language changed (Alt+Shift, Win+Space, the taskbar button): tell the page, which shows
// the empty-line placeholder in that language. Windows sends WM_INPUTLANGCHANGE with the new layout,
// whose low word is its language id. Windows only.
const { execFile } = require('child_process');

const RTL_LANGS = new Set([0x01, 0x0d, 0x20, 0x29, 0x63, 0x8c, 0x92]); // Arabic, Hebrew, Urdu, Persian, Pashto, Dari, Kurdish

/** @param {Electron.BrowserWindow} win */
function followKeyboard(win) {
  if (process.platform !== 'win32') return;
  let changedAt = 0;
  /** @type {'fa' | 'en' | undefined} */
  let lang;
  /** @param {number} langId */
  const tell = (langId) => {
    changedAt = Date.now();
    lang = RTL_LANGS.has(langId & 0x3ff) ? 'fa' : 'en';
    if (!win.isDestroyed()) win.webContents.send('kbd-lang', lang);
  };
  win.hookWindowMessage(0x0051, (_wParam, lParam) => {
    try { tell(lParam.readUInt16LE(0)); } catch { /* an unexpected message shape: ignore */ }
  });
  // At start no switch happens, and Windows may have set the layout before the page could listen, so
  // ask Windows once which layout this window's thread has, and repeat what is known once the page is up.
  win.webContents.on('did-finish-load', () => {
    if (lang) win.webContents.send('kbd-lang', lang);
    const hwnd = win.getNativeWindowHandle();
    const h = hwnd.length >= 8 ? hwnd.readBigUInt64LE(0) : BigInt(hwnd.readUInt32LE(0));
    const ps = 'Add-Type -TypeDefinition \'using System;using System.Runtime.InteropServices;public static class FedoKbd{'
      + '[DllImport("user32.dll")]public static extern IntPtr GetKeyboardLayout(uint t);'
      + '[DllImport("user32.dll")]public static extern uint GetWindowThreadProcessId(IntPtr h,IntPtr p);}\';'
      + `[FedoKbd]::GetKeyboardLayout([FedoKbd]::GetWindowThreadProcessId([IntPtr]${h},[IntPtr]::Zero)).ToInt64() -band 0xFFFF`;
    const asked = Date.now();
    // sent encoded, so no quoting of the script can go wrong on its way to PowerShell
    const enc = Buffer.from(ps, 'utf16le').toString('base64');
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', enc], { windowsHide: true, timeout: 10000 }, (err, out) => {
      const id = parseInt(String(out || '').trim(), 10);
      // a switch heard while PowerShell was answering is newer: keep it
      if (!err && id > 0 && !(changedAt > asked)) tell(id);
    });
  });
}

module.exports = { followKeyboard };
