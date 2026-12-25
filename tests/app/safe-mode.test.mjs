// Safe mode keeps the document as it is, also from the versions panel (#153).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SETTLE, until, wait, withFedo } from '../helpers/app.mjs';

test('restoring a version asks to leave safe mode first (#153)', withFedo({ files: { 'a.md': 'old text\n' } }, async (fedo) => {
  await fedo.caretInFirst();
  await fedo.type(' and new');
  await wait(SETTLE);
  await fedo.save();
  await fedo.key('F8');
  await fedo.key('Control+Shift+h');
  await fedo.page.locator('.h-item').last().click();
  await wait(300);
  await fedo.page.locator('#history button.primary, .hb.primary').first().click();
  assert.ok(await until(async () => (await fedo.toasts()).some((toast) => /safe mode/i.test(toast))), (await fedo.toasts()).join());
  assert.equal(await fedo.dialog(), null);
  assert.equal(await fedo.text(), 'old text and new');
  // naming a version changes nothing in the document
  await fedo.page.locator('.hb', { hasText: /label|name/i }).first().click();
  assert.ok(await until(() => fedo.dialog()));
  await fedo.key('Escape');
  await fedo.key('F8');
  await fedo.page.locator('.hb.primary').first().click();
  await until(() => fedo.dialog());
  await fedo.press('Restore');
  assert.ok(await until(async () => (await fedo.text()) === 'old text'), await fedo.text());
  assert.deepEqual(fedo.errors, []);
}));
