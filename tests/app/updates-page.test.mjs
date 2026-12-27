// Opening «About & updates» looks for a new version by itself. GitHub is a stand-in here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Fedo, until, wait } from '../helpers/app.mjs';

const HOUR = 3_600_000;
const NEWER = { status: 'available', current: '3.8.0', version: '3.9.0', manual: false };

/** every check answers with `found`; `running` is what Fedo knows before the page opens */
async function startWith(running, found = NEWER) {
  const fedo = await Fedo.start({ files: { 'a.md': 'text\n' }, settings: { updateBeta: false } });
  await fedo.app.evaluate(({ BrowserWindow, ipcMain }, { before, answer }) => {
    const send = (state) => BrowserWindow.getAllWindows()[0].webContents.send('update-state', state);
    globalThis.checks = 0;
    ipcMain.removeHandler('update:check');
    ipcMain.handle('update:check', () => {
      globalThis.checks += 1;
      send({ ...before, status: 'checking' });
      send({ ...answer, checkedAt: Date.now() });
    });
    send(before);
  }, { before: { current: '3.8.0', manual: false, ...running }, answer: found });
  await wait(200);
  return fedo;
}
const checks = (fedo) => fedo.app.evaluate(() => globalThis.checks);
const page = (fedo, id) => fedo.page.locator(`.pref-nav-row[data-id="${id}"]`).click();
const openUpdates = async (fedo) => {
  await fedo.key('Control+,');
  await page(fedo, 'about');
};
const line = (fedo) => fedo.page.locator('.pref-state').innerText();

test('opening the updates page finds a version that came out since the last check (#206)', async () => {
  const fedo = await startWith({ status: 'none', checkedAt: Date.now() - HOUR });
  try {
    await openUpdates(fedo);
    assert.match(await until(() => line(fedo), (text) => text.includes('3.9.0')), /3\.9\.0/);
    assert.equal(await checks(fedo), 1);
    assert.equal(await fedo.page.locator('.toast').count(), 0);
    if (process.env.SHOT) await fedo.page.screenshot({ path: process.env.SHOT });
    assert.deepEqual(fedo.errors, []);
  } finally { await fedo.quit(); }
});

test('the main menu opens the updates page with a check too (#206)', async () => {
  const fedo = await startWith({ status: 'none', checkedAt: Date.now() - HOUR });
  try {
    await fedo.page.locator('#btn-menu').click();
    await fedo.page.locator('.menu').getByText('About & updates', { exact: true }).click();
    await until(() => line(fedo), (text) => text.includes('3.9.0'));
    assert.equal(await checks(fedo), 1);
  } finally { await fedo.quit(); }
});

test('the state of the update and its button stand beside the name of Fedo, over the update settings', async () => {
  const fedo = await startWith({ status: 'none', checkedAt: Date.now() });
  try {
    await openUpdates(fedo);
    const app = fedo.page.locator('.pref-about');
    assert.match(await app.locator('.pref-state').innerText(), /Up to date/);
    await app.getByRole('button', { name: 'Check again' }).click();
    await app.getByRole('button', { name: 'Download and install' }).waitFor();
    assert.equal(await fedo.page.locator('.pref-state').count(), 1);
    assert.equal(await fedo.page.locator('.pref-title').innerText(), 'Update settings');
  } finally { await fedo.quit(); }
});

test('its switches, and coming back within a minute, do not check again (#206)', async () => {
  const fedo = await startWith({ status: 'none', checkedAt: Date.now() - HOUR }, { status: 'none', current: '3.8.0', manual: false });
  try {
    await openUpdates(fedo);
    await until(() => checks(fedo));
    await fedo.page.locator('.pref-main [role="switch"]').first().click();
    await page(fedo, 'look');
    await page(fedo, 'about');
    await wait(300);
    assert.equal(await checks(fedo), 1);
  } finally { await fedo.quit(); }
});

test('an update that is ready to install stays when the page opens (#206)', async () => {
  const fedo = await startWith({ status: 'downloaded', version: '3.9.0', checkedAt: Date.now() - HOUR });
  try {
    await openUpdates(fedo);
    await wait(300);
    assert.equal(await checks(fedo), 0);
    assert.equal(await fedo.page.locator('.pref-main').getByRole('button', { name: 'Install and restart' }).count(), 1);
  } finally { await fedo.quit(); }
});

test('the message about a new version comes once, not with every check (#208)', async () => {
  const fedo = await startWith({ status: 'none', checkedAt: Date.now() - HOUR });
  const message = fedo.page.locator('.toast', { hasText: '3.9.0' });
  const checkByItself = () => fedo.page.evaluate(() => window.api.updateCheck());
  try {
    await checkByItself();
    await message.waitFor();
    await message.getByRole('button', { name: 'Later' }).click();
    await message.waitFor({ state: 'detached' });
    await checkByItself();
    await wait(500);
    assert.equal(await message.count(), 0);
    assert.equal(await fedo.page.locator('#upd-pill').isVisible(), true);
  } finally { await fedo.quit(); }
});
