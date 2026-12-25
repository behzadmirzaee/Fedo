// A ready-made fix shows what it will change, does it all at once, and one Ctrl+Z takes it back (#151).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SETTLE, until, wait, withFedo } from '../helpers/app.mjs';

async function fix(fedo, name) {
  await fedo.key('Control+h');
  await fedo.page.locator('#find-presets').click();
  await fedo.page.getByText(name).first().click();
  return await until(() => fedo.dialog());
}
const MD = 'نسخه‌ی 3.5.0 ساعت 12:30 و 12.5 متر، فایل .env خوب است .\n';
test('Persian digits and spaces (#151)', withFedo({ files: { 'a.md': MD } }, async (fedo) => {
  const asked = await fix(fedo, 'Convert English digits to Persian') ?? '';
  if (process.env.SHOT) await fedo.page.screenshot({ path: process.env.SHOT });
  assert.match(asked, /12:30 \/ ۱۲:۳۰/);
  assert.doesNotMatch(asked, /3\.5\.0/);
  await fedo.press('Apply');
  await wait(SETTLE);
  await fedo.save();
  assert.equal(fedo.read('a.md'), 'نسخه‌ی 3.5.0 ساعت ۱۲:۳۰ و ۱۲٫۵ متر، فایل .env خوب است .\n');
  assert.match(await fix(fedo, 'Remove space before punctuation') ?? '', /است \. \/ است\./);
  await fedo.press('Apply');
  await wait(SETTLE);
  await fedo.save();
  assert.equal(fedo.read('a.md'), 'نسخه‌ی 3.5.0 ساعت ۱۲:۳۰ و ۱۲٫۵ متر، فایل .env خوب است.\n');
  assert.deepEqual(fedo.errors, []);
}));
