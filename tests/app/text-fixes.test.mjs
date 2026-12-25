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
test('Persian digits and spaces (#151)', withFedo({ files: { 'a.md': MD }, settings: { persianFixes: true } }, async (fedo) => {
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

/** the rows of the open menu as «name | count», with «*» before the ones that can be used and the state of a switch */
const menuRows = (fedo) => fedo.page.evaluate(() => [...document.querySelectorAll('.menu .mi')].map((row) => {
  const shown = (node) => node && getComputedStyle(node).display !== 'none';
  const count = row.querySelector('.ct'), sw = row.querySelector('.tg');
  return `${row.classList.contains('disabled') ? '' : '*'}${row.querySelector('.lb').textContent}${shown(count) ? ` | ${count.textContent}` : ''}${sw ? ` [${sw.getAttribute('aria-checked')}]` : ''}`;
}));
async function openFixes(fedo) {
  await fedo.key('Control+h');
  await fedo.page.locator('#find-presets').click();
  return await until(() => menuRows(fedo), (rows) => rows.length > 0);
}
const ENGLISH_MD = 'The new  menu ships on Monday , and the team said "looks good" after the the review.\n\nCheck the page,the bar and `a  b , "c"`... then go. Don\'t stop [the  "link" ,](https://a.com).\n\nPas\u200Bted te\u200Bxt.\n';
const PERSIAN_MD = 'بازطراحي نوار و منوي اصلي پنل.\n\nبرگهٔ 12 دی را  ببین،بعد برو.\n';
const EN_ROWS = ['Remove duplicate spaces', 'Remove space before punctuation', 'Add missing space after punctuation', 'Convert three dots to ellipsis (…)', 'Remove invisible characters',
  'Convert straight quotes to curly', 'Convert curly quotes to straight', 'Remove repeated words (the the)', 'Find em dashes'];

test('the English interface starts with English fixes, and a switch brings the Persian ones', withFedo({ files: { 'en.md': ENGLISH_MD, 'fa.md': PERSIAN_MD } }, async (fedo) => {
  await fedo.open('en.md');
  let rows = await openFixes(fedo);
  if (process.env.SHOT) await fedo.page.screenshot({ path: `${process.env.SHOT}-en.png` });
  assert.deepEqual(rows, [
    '*Remove duplicate spaces | 1 match', '*Remove space before punctuation | 1 match', '*Add missing space after punctuation | 1 match', '*Convert three dots to ellipsis (…) | 1 match', '*Remove invisible characters | 2 matches',
    '*Convert straight quotes to curly | 3 matches', 'Convert curly quotes to straight | None', '*Remove repeated words (the the) | 1 match', 'Find em dashes | None', '*Persian text fixes [false]',
  ]);
  await fedo.key('Escape');
  await fedo.open('fa.md');
  rows = await openFixes(fedo);
  assert.equal(rows.at(-1), '*Persian text fixes | 5 matches [false]');
  assert.equal(rows.length, EN_ROWS.length + 1);
  const at = () => fedo.page.locator('.menu .mi.has-more').boundingBox();
  const before = await at();
  await fedo.page.locator('.menu .mi.has-more').click();
  rows = await until(() => menuRows(fedo), (list) => list.length > EN_ROWS.length + 1);
  if (process.env.SHOT) await fedo.page.screenshot({ path: `${process.env.SHOT}-en-on.png` });
  assert.deepEqual(rows.slice(-5), ['*Persian text fixes [true]', '*Convert هٔ and ۀ to ه | 1 match', '*Convert Arabic ي and ك to Persian | 3 matches', '*Convert English digits to Persian | 1 match', 'Convert Persian digits to English | None']);
  assert.deepEqual(await at(), before, 'the switch stays under the pointer');
  // the choice is kept, and the menu opens with it
  await fedo.key('Escape');
  rows = await openFixes(fedo);
  assert.equal(rows.length, EN_ROWS.length + 5);
  await fedo.page.locator('.menu .mi.has-more').click();
  rows = await until(() => menuRows(fedo), (list) => list.length === EN_ROWS.length + 1);
  assert.match(rows.at(-1), /^\*Persian text fixes \| 5 matches \[false\]$/);
  assert.deepEqual(fedo.errors, []);
}));
test('the Persian interface always shows the Persian fixes, without a switch', withFedo({ files: { 'fa.md': PERSIAN_MD }, settings: { uiLang: 'fa', persianFixes: false } }, async (fedo) => {
  const rows = await openFixes(fedo);
  if (process.env.SHOT) await fedo.page.screenshot({ path: `${process.env.SHOT}-fa.png` });
  assert.equal(rows.length, EN_ROWS.length + 4);
  assert.match(rows[0], /^\*تبدیل هٔ و ۀ به ه \| ۱ مورد$/);
  assert.equal(await fedo.page.locator('.menu .tg').count(), 0);
  assert.deepEqual(fedo.errors, []);
}));
test('each English fix changes what it says and nothing else', withFedo({ files: { 'en.md': ENGLISH_MD } }, async (fedo) => {
  for (const [name, asked] of [
    ['Remove duplicate spaces', /Fix 1 match\?/], ['Remove space before punctuation', /Monday ,/], ['Add missing space after punctuation', /page,the/], ['Convert three dots', /…/],
    ['Remove invisible characters', /Hidden marks/], ['Convert straight quotes to curly', /“looks/], ['Remove repeated words', /the the/],
  ]) {
    assert.match(await fix(fedo, name) ?? '', asked, name);
    if (process.env.SHOT && /invisible|duplicate/.test(name)) await fedo.page.screenshot({ path: `${process.env.SHOT}-${name.split(' ')[1]}.png` });
    await fedo.press('Apply');
    await wait(SETTLE);
  }
  await fedo.save();
  assert.equal(fedo.read('en.md'), 'The new menu ships on Monday, and the team said “looks good” after the review.\n\nCheck the page, the bar and `a  b , "c"`… then go. Don’t stop [the  "link" ,](https://a.com).\n\nPasted text.\n');
  await fix(fedo, 'Convert curly quotes to straight');
  await fedo.press('Apply');
  await wait(SETTLE);
  await fedo.save();
  assert.match(fedo.read('en.md'), /said "looks good" after the review\.[^]*Don't stop/);
  assert.deepEqual(fedo.errors, []);
}));
