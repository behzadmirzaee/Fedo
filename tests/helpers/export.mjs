import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { until } from './app.mjs';

/** exports the open document as HTML beside it, and gives the page as a browser lays it out */
export async function exported(fedo, read) {
  await fedo.key('Control+Shift+s');
  await fedo.page.locator('.save-modal').waitFor();
  await fedo.page.locator('.sv-fmt[data-ext="html"]').click();
  const md = fedo.page.locator('.sv-fmt[data-ext="md"]');
  if ((await md.getAttribute('aria-checked')) === 'true') await md.click();
  await fedo.page.locator('.save-modal .btn.primary').click();
  assert.ok(await until(() => existsSync(fedo.path('a.html')), Boolean, 15000));
  return fedo.app.evaluate(async ({ BrowserWindow }, [path, source]) => {
    const win = new BrowserWindow({ show: false, width: 900, height: 900 });
    try {
      await win.loadFile(path);
      return await win.webContents.executeJavaScript(`document.fonts.ready.then(() => (${source})())`);
    } finally { win.destroy(); }
  }, [fedo.path('a.html'), String(read)]);
}
