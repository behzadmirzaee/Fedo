// Another language for a code block that has text: the layout follows at once (#250).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SETTLE, until, wait, withFedo } from '../helpers/app.mjs';

const CODE = '<div class="box">\n  <h2 data-id="1">توده تخمدان چگونه بررسی میشود؟<span style="font-size: 27px"></span></h2>\n</div>';
const look = (fedo) => fedo.page.evaluate(() => {
  const block = document.querySelector('.pane.active .milkdown-code-block');
  const gutter = block.querySelector('.cm-gutters');
  return {
    plain: block.classList.contains('nv-code-text') || !!block.closest('.nv-code-text'),
    numbers: !!gutter && getComputedStyle(gutter).display !== 'none',
    persian: getComputedStyle([...block.querySelectorAll('.cm-line')][1]).direction,
  };
});
const AS_TEXT = { plain: true, numbers: false, persian: 'rtl' };
const AS_CODE = { plain: false, numbers: true, persian: 'ltr' };
async function choose(fedo, language) {
  await fedo.page.locator('.pane.active .milkdown-code-block').hover();
  await fedo.page.evaluate(() => document.querySelector('.pane.active .milkdown-code-block [aria-haspopup]').click());
  await fedo.page.locator(`.lm-row[data-name="${language}"]`).first().click();
}
const same = (wanted) => (now) => JSON.stringify(now) === JSON.stringify(wanted);

test('from text to HTML and back, and with Ctrl+Z (#250)', withFedo({ files: { 'a.md': `top\n\n\`\`\`\n${CODE}\n\`\`\`\n\nend\n` } }, async (fedo) => {
  assert.deepEqual(await until(() => look(fedo), same(AS_TEXT)), AS_TEXT);
  await choose(fedo, 'HTML');
  assert.deepEqual(await until(() => look(fedo), same(AS_CODE), 2000), AS_CODE);
  await fedo.page.locator('.pane.active .ProseMirror > p').first().click();
  await fedo.key('Control+z');
  assert.deepEqual(await until(() => look(fedo), same(AS_TEXT), 2000), AS_TEXT);
  await fedo.key('Control+y');
  assert.deepEqual(await until(() => look(fedo), same(AS_CODE), 2000), AS_CODE);
  await wait(SETTLE);
  await fedo.save();
  assert.ok(fedo.read('a.md').includes(CODE));
  await choose(fedo, 'Text');
  assert.deepEqual(await until(() => look(fedo), same(AS_TEXT), 2000), AS_TEXT);
  assert.deepEqual(fedo.errors, []);
}));
