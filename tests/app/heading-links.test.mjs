// Ctrl+click on a link to a heading moves the page there (#152).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { until, wait, withFedo } from '../helpers/app.mjs';

const filler = Array.from({ length: 30 }, (_, i) => `line ${i}`).join('\n\n');
const HEADINGS = [['Plain title', '#plain-title'], ['عنوان ساده', '#عنوان-ساده'], ['نصب و راه‌اندازی', '#نصب-و-راه‌اندازی'], ['1. Intro', '#1-intro'], ['What’s new?', '#whats-new'], ['مقدمه (کوتاه)', '#مقدمه-کوتاه']];
const MD = `${HEADINGS.map(([, link], i) => `[go${i}](${link})`).join('\n\n')}\n\n[twin](#same-1)\n\n[far](other.md#far-part)\n\n${[...HEADINGS.map(([text]) => text), 'Same', 'Same'].map((text) => `## ${text}\n\n${filler}`).join('\n\n')}\n`;
const FILES = { 'a.md': MD, 'other.md': `${filler}\n\n## Far part\n\n${filler}\n` };

/** how far the heading is from the top of the page */
const fromTop = (fedo, text, nth = 0) => fedo.page.evaluate(([title, n]) => {
  const pane = document.querySelector('.pane.active');
  const heading = [...pane.querySelectorAll('.ProseMirror h2')].filter((h) => h.innerText.trim() === title)[n];
  return heading ? Math.round(heading.getBoundingClientRect().top - pane.getBoundingClientRect().top) : null;
}, [text, nth]);
const near = (y) => y !== null && y > 0 && y < 80;
const press = (fedo, text) => fedo.page.locator('.pane.active .ProseMirror a', { hasText: new RegExp(`^${text}$`) }).first().click({ modifiers: ['ControlOrMeta'] });
const toTop = async (fedo) => { await fedo.page.evaluate(() => { document.querySelector('.pane.active').scrollTop = 0; }); await wait(800); };

for (const safe of [false, true]) {
  test(`links to headings${safe ? ' in safe mode' : ''} (#152)`, withFedo({ files: FILES, open: ['a.md'] }, async (fedo) => {
    if (safe) await fedo.key('F8');
    for (const [i, [text]] of HEADINGS.entries()) {
      await toTop(fedo);
      await press(fedo, `go${i}`);
      const y = await until(() => fromTop(fedo, text), near, 4000);
      assert.ok(near(y), `${text}: ${y}`);
      await wait(900);
      assert.ok(near(await fromTop(fedo, text)), `${text} stays`);
    }
    await toTop(fedo);
    await press(fedo, 'twin');
    assert.ok(near(await until(() => fromTop(fedo, 'Same', 1), near, 4000)));
    await toTop(fedo);
    await press(fedo, 'far');
    await until(async () => (await fedo.tabs()).some((tab) => tab.active && tab.name === 'other.md'));
    assert.ok(near(await until(() => fromTop(fedo, 'Far part'), near, 5000)), String(await fromTop(fedo, 'Far part')));
  }));
}

test('an ordinary click still never moves the page (#62)', withFedo({ files: FILES, open: ['a.md'] }, async (fedo) => {
  await fedo.page.locator('.pane.active .ProseMirror > p').nth(2).click();
  await fedo.page.evaluate(() => { document.querySelector('.pane.active').scrollTop += 200; });
  await wait(300);
  assert.equal(await fedo.page.evaluate(() => document.querySelector('.pane.active').scrollTop), 0);
}));
