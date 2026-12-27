// Beta versions: who gets them, and how they are shown.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Fedo, until, wait } from '../helpers/app.mjs';

const betaSwitch = (fedo, label = 'Get beta versions') => fedo.page.getByRole('switch', { name: label });
const openUpdates = async (fedo) => {
  await fedo.key('Control+,');
  await fedo.page.locator('.pref-nav-row[data-id="about"]').click();
};
const running = (fedo, state) => fedo.app.evaluate(({ BrowserWindow }, value) => { BrowserWindow.getAllWindows()[0].webContents.send('update-state', value); }, { status: 'none', manual: false, checkedAt: Date.now(), ...state });
const chosen = (fedo) => JSON.parse(fedo.read('profile/settings.json')).updateBeta;

test('betas come only once they are turned on', async () => {
  const fedo = await Fedo.start({ files: { 'a.md': 'text\n' }, settings: { updateBeta: false } });
  try {
    await running(fedo, { current: '3.7.1', beta: false });
    await openUpdates(fedo);
    assert.equal(await betaSwitch(fedo).getAttribute('aria-checked'), 'false');
    await betaSwitch(fedo).click();
    assert.equal(await until(() => chosen(fedo)), true);
  } finally { await fedo.quit(); }
});

test('a beta turns betas on by itself, but not again after they were turned off', async () => {
  const fedo = await Fedo.start({ files: { 'a.md': 'text\n' } });
  try {
    await running(fedo, { current: '3.8.0-beta.2', beta: true });
    assert.equal(await until(() => chosen(fedo)), true);
    await openUpdates(fedo);
    assert.match(await fedo.page.locator('.pref-about').innerText(), /3\.8\.0 beta 2/);
    await betaSwitch(fedo).click();
    assert.equal(await until(() => chosen(fedo), (value) => value === false), false);
    await running(fedo, { current: '3.8.0-beta.2', beta: true });
    await wait(600);
    assert.equal(chosen(fedo), false);
  } finally { await fedo.quit(); }
});

test('a beta has its name in Persian too', async () => {
  const fedo = await Fedo.start({ files: { 'a.md': 'text\n' }, settings: { uiLang: 'fa' } });
  try {
    await running(fedo, { current: '3.8.0-beta.2', beta: true, status: 'available', version: '3.8.0-beta.3' });
    await openUpdates(fedo);
    assert.match(await fedo.page.locator('.pref-about').innerText(), /۳\.۸\.۰ بتا ۲/);
    assert.match(await fedo.page.locator('.pref-state').innerText(), /۳\.۸\.۰ بتا ۳/);
    if (process.env.SHOT) await fedo.page.screenshot({ path: process.env.SHOT });
  } finally { await fedo.quit(); }
});

test('the updates page opens before any new version was found', async () => {
  const fedo = await Fedo.start({ files: { 'a.md': 'text\n' } });
  try {
    await openUpdates(fedo);
    await fedo.page.locator('.pref-state').waitFor({ timeout: 4000 });
    assert.deepEqual(fedo.errors, []);
  } finally { await fedo.quit(); }
});
