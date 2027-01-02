// A document as an HTML or PDF file. The page makes the HTML; the PDF is printed from it in a hidden window.
const fsp = require('fs').promises;
const path = require('path');

/**
 * @param {{
 *   ipcMain: Electron.IpcMain, app: Electron.App, BrowserWindow: typeof Electron.BrowserWindow, windowOf: import('./window-list').WindowOf,
 *   pickers: ReturnType<typeof import('./file-pickers').setupFilePickers>,
 * }} parts
 */
function setupExport({ ipcMain, app, BrowserWindow, windowOf, pickers }) {
  ipcMain.handle('export:html', async (e, /** @type {string} */ html, /** @type {string} */ suggested, /** @type {string | undefined} */ directPath) => {
    const r = directPath ? { canceled: false, filePath: directPath } : await pickers.save(windowOf(e), { defaultPath: suggested, filters: [{ name: 'HTML', extensions: ['html'] }] });
    if (r.canceled) return null;
    await fsp.writeFile(r.filePath, html, 'utf8');
    return r.filePath;
  });
  ipcMain.handle('export:pdf', async (e, /** @type {string} */ html, /** @type {string} */ suggested, /** @type {string | undefined} */ baseDir, /** @type {'pages' | 'continuous'} */ layout, /** @type {string | undefined} */ directPath) => {
    const r = directPath ? { canceled: false, filePath: directPath } : await pickers.save(windowOf(e), { defaultPath: suggested, filters: [{ name: 'PDF', extensions: ['pdf'] }] });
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
        // print, and if anything spilled onto a second page, grow the page a little and print again
        /** @type {Buffer | undefined} */
        let pdf;
        for (let i = 0; i < 8; i++) {
          pdf = await pw.webContents.printToPDF({ printBackground: true, pageSize: { width: A4_W_IN, height: h }, preferCSSPageSize: false });
          const pages = (pdf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) || []).length;
          if (pages <= 1 || h >= 200) break;
          h = Math.min(200, h * (1 + 0.06 * Math.min(pages - 1, 5)) + 0.25);
        }
        if (pdf) await fsp.writeFile(r.filePath, pdf);
        return r.filePath;
      }
      // the page has @page { margin: 0 } and its own padding, repeated on every page, so a coloured sheet reaches the paper's edges
      const pdf = await pw.webContents.printToPDF({ printBackground: true, pageSize: 'A4' });
      await fsp.writeFile(r.filePath, pdf);
    } finally {
      pw.destroy();
      fsp.unlink(tmp).catch(() => {});
    }
    return r.filePath;
  });
}

module.exports = { setupExport };
