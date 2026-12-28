// Selecting with the mouse moves the page on at its edges (#158), and a click or a selection of one line does not (#62).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { until, wait, withFedo } from '../helpers/app.mjs';
import { picture } from '../helpers/picture.mjs';

const paragraphs = Array.from({ length: 60 }, (_, i) => `این پاراگراف شماره‌ی ${i} است و some English words هم دارد.`).join('\n\n');
const DOC = `# تیتر بالای سند\n\n* مورد فهرست\n\n> نقل قول\n\n${paragraphs}\n\nآخر سند\n`;
const TABLE = `| الف | ب |\n| --- | --- |\n${Array.from({ length: 60 }, (_, i) => `| خانه ${i} | مقدار ${i} |`).join('\n')}\n`;

const top = (fedo) => fedo.page.evaluate(() => Math.round(document.querySelector('.pane.active').scrollTop));
const setTop = async (fedo, y) => { await fedo.page.evaluate((to) => { const pane = document.querySelector('.pane.active'); pane.scrollTop = to ?? pane.scrollHeight; }, y); await wait(200); };
const pane = (fedo) => fedo.page.locator('.pane.active').boundingBox();
const selected = (fedo) => fedo.page.evaluate(() => getSelection().toString().trim());
const middle = async (fedo, selector) => {
  const { x, y, width, height } = await fedo.page.locator(`.pane.active .ProseMirror > ${selector}`).first().boundingBox();
  return [x + width - 30, y + height / 2];
};
/** presses at a place and takes the pointer to a height, as a hand would */
async function drag(fedo, [x, y], toY) {
  const { mouse } = fedo.page;
  await mouse.move(x, y);
  await mouse.down();
  await mouse.move(x - 40, y + (toY > y ? 30 : -30), { steps: 4 });
  await mouse.move(x - 60, toY, { steps: 10 });
}

for (const safe of [false, true]) {
  for (const [what, selector, start] of [['a heading', 'h1', 'سند'], ['a list item', '* li p', 'فهرست'], ['a quote', 'blockquote p', 'قول'], ['a paragraph', 'p', null]]) {
    test(`from ${what} down to the end of the document${safe ? ' in safe mode' : ''} (#158)`, withFedo({ files: { 'a.md': DOC } }, async (fedo) => {
      if (safe) await fedo.key('F8');
      const { y, height } = await pane(fedo);
      await drag(fedo, await middle(fedo, selector), y + height + 30);
      const end = await fedo.page.evaluate(() => { const box = document.querySelector('.pane.active'); return Math.round(box.scrollHeight - box.clientHeight); });
      assert.equal(await until(() => top(fedo), (now) => now >= end - 1), end);
      await wait(200);
      await fedo.page.mouse.up();
      const text = await selected(fedo);
      assert.match(text, /شماره‌ی 59[^\n]*\s+آخر/, text.slice(-120));
      if (start) assert.ok(text.split('\n')[0].includes(start) || text.includes('شماره‌ی 0'), text.slice(0, 60));
      await wait(900);
      assert.equal(await top(fedo), end, 'the page stays where it is after the button is released');
      assert.equal(await selected(fedo), text);
      assert.deepEqual(fedo.errors, []);
    }));
  }
}

test('from the last line up to the first (#158)', withFedo({ files: { 'a.md': DOC } }, async (fedo) => {
  await setTop(fedo);
  const { y } = await pane(fedo);
  const { x, y: lineY, width, height } = await fedo.page.locator('.pane.active .ProseMirror > p').last().boundingBox();
  await drag(fedo, [x + width - 30, lineY + height / 2], y - 20);
  assert.equal(await until(() => top(fedo), (now) => now === 0), 0);
  await wait(200);
  await fedo.page.mouse.up();
  assert.match(await selected(fedo), /شماره‌ی 0 .*شماره‌ی 59/s);
}));

test('the page stops with the pointer, and the selection ends on the line under it (#158)', withFedo({ files: { 'a.md': DOC } }, async (fedo) => {
  const { y, height } = await pane(fedo);
  const start = await middle(fedo, 'h1');
  await drag(fedo, start, y + height - 4);
  assert.ok(await until(() => top(fedo), (now) => now > 150) > 150);
  await fedo.page.mouse.move(start[0] - 60, y + height / 2, { steps: 5 });
  await wait(100);
  const still = await top(fedo);
  await wait(400);
  assert.equal(await top(fedo), still);
  const under = await fedo.page.evaluate(([x, at]) => document.elementFromPoint(x, at).closest('p')?.textContent ?? null, [start[0] - 60, y + height / 2]);
  const last = (await selected(fedo)).split('\n').at(-1).trim();
  if (under) assert.ok(under.startsWith(last), `${last} | ${under}`);
  await fedo.page.mouse.up();
  await fedo.page.mouse.move(start[0], y + height + 30);
  await wait(400);
  assert.equal(await top(fedo), still, 'without the button nothing moves');
}));

test('a click and a selection inside one line near the edge leave the page alone (#158, #62)', withFedo({ files: { 'a.md': DOC } }, async (fedo) => {
  const { y, height } = await pane(fedo);
  const { x, width } = await fedo.page.locator('.pane.active .ProseMirror > p').first().boundingBox();
  const line = y + height - 12;
  await fedo.page.mouse.click(x + width - 40, line);
  await wait(500);
  assert.equal(await top(fedo), 0);
  await fedo.page.mouse.move(x + width - 40, line);
  await fedo.page.mouse.down();
  await fedo.page.mouse.move(x + width - 220, line + 4, { steps: 8 });
  await wait(500);
  await fedo.page.mouse.up();
  assert.equal(await top(fedo), 0);
}));

test('cells of a long table (#158)', withFedo({ files: { 'a.md': TABLE } }, async (fedo) => {
  const { y, height } = await pane(fedo);
  await drag(fedo, await middle(fedo, '* td'), y + height - 6);
  assert.ok(await until(() => top(fedo), (now) => now > 300) > 300);
  await fedo.page.mouse.up();
  const cells = await fedo.page.locator('.pane.active .selectedCell').count();
  assert.ok(cells > 15, String(cells));
}));

test('only the side of a split view under the pointer moves (#158)', withFedo({ files: { 'a.md': DOC, 'b.md': DOC } }, async (fedo) => {
  await fedo.key('Control+\\');
  await wait(400);
  const other = fedo.page.locator('.sp-list button');
  if (await other.count()) await other.first().click();
  await wait(600);
  assert.equal(await fedo.page.locator('.pane:visible').count(), 2);
  const { y, height } = await pane(fedo);
  await drag(fedo, await middle(fedo, 'h1'), y + height - 4);
  assert.ok(await until(() => top(fedo), (now) => now > 100) > 100);
  await fedo.page.mouse.up();
  assert.deepEqual(await fedo.page.locator('.pane:visible:not(.active)').evaluateAll((boxes) => boxes.map((box) => box.scrollTop)), [0]);
}));

test('carrying selected text to another place does not start it (#158)', withFedo({ files: { 'a.md': DOC } }, async (fedo) => {
  await fedo.page.evaluate(() => { window.carried = 0; window.addEventListener('dragstart', () => { window.carried++; }, true); });
  const { mouse } = fedo.page;
  const { y, height } = await pane(fedo);
  const [x, lineY] = await middle(fedo, 'p');
  await mouse.click(x, lineY, { clickCount: 3 });
  await wait(600);
  await mouse.move(x, lineY);
  await mouse.down();
  await wait(250); // a Mac takes a quicker move for a new selection
  await mouse.move(x - 8, lineY + 8, { steps: 8 });
  assert.equal(await fedo.page.evaluate(() => window.carried), 1);
  await mouse.move(x - 20, y + height - 60, { steps: 6 });
  await wait(300);
  assert.equal(await top(fedo), 0);
  await mouse.up();
}));

test('resizing a picture does not start it (#158)', withFedo({ files: { 'a.md': `first line here\n\n![](a.png)\n\n${paragraphs}\n`, 'a.png': picture(400, 300) }, open: ['a.md'] }, async (fedo) => {
  const { mouse } = fedo.page;
  const { y, height } = await pane(fedo);
  await fedo.page.locator('.pane.active .ProseMirror > p').first().click({ clickCount: 3 });
  await wait(700);
  const handle = fedo.page.locator('.pane.active .image-resize-handle');
  const box = await handle.boundingBox();
  await mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await mouse.down();
  await mouse.move(box.x + box.width / 2, y + height - 6, { steps: 8 });
  await wait(500);
  assert.equal(await top(fedo), 0);
  await mouse.up();
}));
