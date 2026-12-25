// HTML and PDF made in another folder than the document's have its pictures (#126).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { until, wait, withFedo } from '../helpers/app.mjs';
import { picture } from '../helpers/picture.mjs';

const FILES = { 'docs/a.md': 'text\n\n![](assets/p%20\\(1\\).png)\n\nend\n', 'docs/assets/p (1).png': picture(300, 200, [200, 40, 40]), 'out/x.txt': '' };
/** makes only this export of the open document, in this folder, through the save window */
async function exportOnly(fedo, kind, folder) {
  await fedo.answer('file:open-folder-dialog', (path) => path, fedo.path(folder));
  await fedo.key('Control+Shift+s');
  await fedo.page.locator('.save-modal').waitFor();
  await fedo.page.locator('.sv-folder .hb').click();
  await fedo.page.locator(`.sv-fmt[data-ext="${kind}"]`).click();
  const md = fedo.page.locator('.sv-fmt[data-ext="md"]');
  if ((await md.getAttribute('aria-checked')) === 'true') await md.click();
  await fedo.page.locator('.save-modal .btn.primary').click();
  const file = `${folder}/a.${kind}`;
  await until(() => existsSync(fedo.path(file)), Boolean, 20000);
  await wait(kind === 'pdf' ? 1500 : 500);
  return readFileSync(fedo.path(file));
}
const pictureInPdf = (bytes) => /\/Subtype\s*\/Image/.test(bytes.toString('latin1')) || [...bytes.toString('latin1').matchAll(/stream\r?\n/g)].some(({ index }) => {
  try { return /\/Subtype\s*\/Image/.test(inflateSync(bytes.subarray(index + 7)).toString('latin1')); } catch { return false; }
});

/** the picture of an HTML file, as a browser finds it */
const widthInHtml = (fedo, file) => fedo.app.evaluate(async ({ BrowserWindow }, path) => {
  const window = new BrowserWindow({ show: false });
  try {
    await window.loadFile(path);
    return await window.webContents.executeJavaScript('document.querySelector("img").naturalWidth');
  } finally { window.destroy(); }
}, fedo.path(file));

for (const folder of ['out', 'docs/inner', 'docs']) {
  test(`only HTML, in ${folder} (#126)`, withFedo({ files: { ...FILES, 'docs/inner/x.txt': '' }, open: ['docs/a.md'] }, async (fedo) => {
    await exportOnly(fedo, 'html', folder);
    assert.equal(await widthInHtml(fedo, `${folder}/a.html`), 300);
    assert.equal(existsSync(fedo.path(`${folder}/a.md`)), folder === 'docs');
    assert.deepEqual((await fedo.toasts()).filter((toast) => /picture/i.test(toast)), []);
  }));
  test(`only PDF, in ${folder} (#126)`, withFedo({ files: { ...FILES, 'docs/inner/x.txt': '' }, open: ['docs/a.md'] }, async (fedo) => {
    assert.ok(pictureInPdf(await exportOnly(fedo, 'pdf', folder)));
    assert.equal(existsSync(fedo.path(`${folder}/assets`)), folder === 'docs');
  }));
}
