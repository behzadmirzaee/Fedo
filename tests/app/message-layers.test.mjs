// A window covers the messages that were already there; one that comes from inside it stands over it (#179).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { until, wait, withFedo } from '../helpers/app.mjs';

const SAVE = '.save-modal';
/** the buttons and fields of `box` that a press would not reach because a message is over them */
const covered = (fedo, box) => fedo.page.evaluate((selector) => [...document.querySelectorAll(`${selector} :is(button, input)`)].filter((node) => {
  const { x, y, width, height } = node.getBoundingClientRect();
  return node.checkVisibility() && document.elementFromPoint(x + width / 2, y + height / 2)?.closest('.toast');
}).map((node) => node.textContent.trim() || node.id), box);
const saved = async (fedo, name) => {
  await fedo.page.locator(SAVE).waitFor({ timeout: 4000 });
  await wait(150);
  await fedo.page.locator('#sv-name').fill(name);
  await fedo.key('Enter');
};
const cards = (fedo) => fedo.page.locator('.save-card').count();

for (const uiLang of ['en', 'fa']) {
  test(`the message about the first file does not cover the save window of the second, in ${uiLang} (#179)`, withFedo({ files: { 'a.md': 'one\n' }, settings: { uiLang } }, async (fedo) => {
    for (const text of ['first', 'second']) {
      await fedo.key('Control+t');
      await wait(350);
      await fedo.type(text);
    }
    await fedo.key('Control+Alt+s');
    await saved(fedo, 'first');
    await until(() => cards(fedo));
    await fedo.page.locator(SAVE).waitFor({ timeout: 4000 });
    await wait(300);
    assert.deepEqual(await covered(fedo, SAVE), []);
    await fedo.key('Escape');
    await until(async () => !(await fedo.page.locator(SAVE).count()));
    assert.equal(await cards(fedo), 1);
    await fedo.page.locator('.save-card .msg-x').click({ timeout: 2000 });
    await until(async () => !(await cards(fedo)));
  }));
}

test('a message from inside the settings stands over them (#179)', withFedo({ files: { 'a.md': 'one\n' } }, async ({ page }) => {
  await page.keyboard.press('Control+,');
  await page.locator('.pref-nav-row[data-id="ai"]').click();
  await page.locator('.pref-row', { hasText: 'My prompts' }).first().click();
  await page.locator('.pref-btn', { hasText: 'New prompt' }).first().click();
  await page.locator('.pref-btn', { hasText: /^Save/ }).first().click();
  const toast = page.locator('.toast');
  await toast.waitFor({ timeout: 4000 });
  assert.ok(await toast.evaluate((node) => {
    const { x, y, width, height } = node.getBoundingClientRect();
    return node.contains(document.elementFromPoint(x + width / 2, y + height / 2));
  }));
}));
