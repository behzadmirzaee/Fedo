// A click on an empty place takes the selection away, and beside the text it puts the caret in the nearest line (#256).
import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { Fedo, SETTLE, until, wait } from '../helpers/app.mjs';
import { picture } from '../helpers/picture.mjs';

const TEXT = `# Title

first words here

| a | b |
| - | - |
| one | two |

between

![](p.png)

after picture

---

after line

\`\`\`js
const a = 1;
const b = 2;
\`\`\`

\`\`\`mermaid
graph LR; A --> B
\`\`\`

last words
`;
const PM = '.pane.active .ProseMirror';
let fedo;
let n = 0;
before(async () => {
  fedo = await Fedo.start({ files: { 'anchor.md': 'anchor\n', 'p.png': picture() }, open: ['anchor.md'] });
  await fedo.app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0].setSize(1500, 1000); });
});
after(async () => { await fedo.quit(); assert.deepEqual(fedo.errors, []); });
beforeEach(async () => {
  const name = `blank-${++n}.md`;
  fedo.write(name, TEXT);
  await fedo.open(name);
  await wait(200);
});

const now = () => fedo.page.evaluate((pm) => {
  const at = getSelection(), node = at.focusNode instanceof Element ? at.focusNode : at.focusNode?.parentElement;
  return {
    caret: at.isCollapsed && document.activeElement.isContentEditable ? node?.closest('p, h1, .cm-line')?.textContent : null,
    marked: document.querySelectorAll(`${pm} .ProseMirror-selectednode, ${pm} .selectedCell, ${pm} .selected`).length,
    bars: [...document.querySelectorAll('.milkdown-toolbar[data-show="true"]')].filter((bar) => bar.getClientRects().length).length,
    scroll: document.querySelector('.pane.active').scrollTop,
  };
}, PM);
const clean = (caret) => ({ caret, marked: 0, bars: 0 });
const settled = async (caret) => {
  const { scroll: _scroll, ...rest } = await until(now, (state) => state.caret === caret && !state.marked && !state.bars, 1500);
  assert.deepEqual(rest, clean(caret));
};
/** clicks in the margin, at the height of an element */
async function clickBeside(selector, side = 'left') {
  const box = await fedo.page.locator(`${PM} ${selector}`).first().boundingBox();
  const pane = await fedo.page.locator('.pane.active').boundingBox();
  const x = side === 'left' ? pane.x + 30 : pane.x + pane.width - 40, y = box.y + box.height / 2;
  assert.ok(await fedo.page.evaluate(([left, top]) => document.elementFromPoint(left, top).matches('.pane, .wysiwyg, .milkdown'), [x, y]), 'this is the margin');
  await fedo.page.mouse.click(x, y);
}
const paragraph = (text) => fedo.page.locator(`${PM} p`, { hasText: text }).first();
const FIRST = 'p:has-text("first words")';

test('selected words: the toolbar closes and the caret is in the line beside the click (#256)', async () => {
  for (const side of ['left', 'right']) {
    await paragraph('first words').dblclick();
    assert.ok(await until(async () => (await now()).bars));
    const { scroll } = await now();
    await clickBeside(FIRST, side);
    await settled('first words here');
    assert.equal((await now()).scroll, scroll);
  }
  await fedo.type('X');
  await wait(SETTLE);
  assert.match(await fedo.text(), /first words hereX|Xfirst words here/);
});

test('a cell, and the whole table (#256)', async () => {
  await fedo.page.locator(`${PM} td`).first().click();
  await until(async () => (await now()).marked);
  await clickBeside(FIRST);
  await settled('first words here');
  await fedo.page.locator(`${PM} td`).first().click();
  await fedo.key('Control+a');
  await fedo.key('Control+a');
  await until(async () => (await now()).marked > 1);
  await clickBeside('p:has-text("between")');
  await settled('between');
});

test('a picture and a dividing line; a click right beside them selects nothing (#256)', async () => {
  await fedo.page.locator(`${PM} .milkdown-image-block img`).click();
  assert.ok(await until(async () => (await now()).marked));
  await clickBeside('.milkdown-image-block');
  const { caret, marked, bars } = await until(now, (state) => state.caret && !state.marked);
  assert.deepEqual([marked, bars], [0, 0]);
  assert.match(caret, /^(between|after picture)$/);
  await fedo.page.locator(`${PM} hr`).click();
  assert.ok(await until(async () => (await now()).marked));
  await clickBeside('hr');
  const line = await until(now, (state) => state.caret && !state.marked);
  assert.equal(line.marked, 0);
  assert.match(line.caret, /^after (picture|line)$/);
});

const codeSelection = () => fedo.page.evaluate((pm) => document.querySelectorAll(`${pm} .cm-selectionBackground`).length, PM);
test('words in code: a click in the margin or on other text takes them away; a drawn diagram stays closed (#256)', async () => {
  const code = fedo.page.locator(`${PM} .cm-line`, { hasText: 'const a' });
  const clicks = [() => clickBeside('p:has-text("after line")'), () => paragraph('after line').click()];
  for (const click of clicks) {
    await code.dblclick();
    assert.ok(await until(codeSelection));
    await click();
    assert.equal(await until(codeSelection, (count) => !count, 1500), 0);
    await settled('after line');
  }
  await clickBeside('.milkdown-code-block');
  assert.match((await until(now, (state) => state.caret?.startsWith('const'))).caret, /^const/);
  await fedo.page.locator(`${PM} .milkdown-code-block`).nth(1).scrollIntoViewIfNeeded();
  const diagram = fedo.page.locator(`${PM} .milkdown-code-block`).nth(1);
  const look = await diagram.getAttribute('class');
  const box = await diagram.boundingBox(), pane = await fedo.page.locator('.pane.active').boundingBox();
  await fedo.page.mouse.click(pane.x + 30, box.y + box.height / 2);
  await wait(200);
  assert.equal(await diagram.getAttribute('class'), look);
});

test('the empty part of the sidebar and the status bar (#256)', async () => {
  const blank = { sidebar: '#outline-body', status: '#statusbar .grow' };
  for (const place of Object.values(blank)) {
    for (const choose of [
      () => paragraph('first words').dblclick(),
      async () => { await fedo.page.locator(`${PM} td`).first().click(); await wait(80); await fedo.key('Control+a'); await fedo.key('Control+a'); },
      () => fedo.page.locator(`${PM} hr`).click(),
    ]) {
      await choose();
      assert.ok(await until(async () => { const { bars, marked } = await now(); return bars || marked; }));
      const box = await fedo.page.locator(place).boundingBox();
      await fedo.page.mouse.click(box.x + box.width / 2, box.y + Math.max(box.height - 6, 0));
      const { marked, bars } = await until(now, (state) => !state.marked && !state.bars, 1500);
      assert.deepEqual({ place, marked, bars }, { place, marked: 0, bars: 0 });
    }
  }
});

test('a drag that ends in the margin, and the buttons, keep the selection', async () => {
  const box = await paragraph('first words').boundingBox();
  const pane = await fedo.page.locator('.pane.active').boundingBox();
  await fedo.page.mouse.move(box.x + 60, box.y + box.height / 2);
  await fedo.page.mouse.down();
  await fedo.page.mouse.move(pane.x + 30, box.y + box.height / 2, { steps: 6 });
  await fedo.page.mouse.up();
  await wait(150);
  assert.ok(await fedo.page.evaluate(() => getSelection().toString().length));
  await paragraph('first words').dblclick();
  const word = await fedo.page.evaluate(() => getSelection().toString());
  await fedo.page.locator('#btn-fedora').click();
  await wait(200);
  await fedo.key('Escape');
  await wait(200);
  assert.equal(await fedo.page.evaluate(() => getSelection().toString()), word);
});

test('a click in a cell that is handled late does not take the selection back from the next click (#256)', async () => {
  await fedo.page.evaluate(() => {
    const { setTimeout: real } = window;
    window.setTimeout = (run, ms, ...args) => real(run, ms || 400, ...args);
    window.restoreTimers = () => { window.setTimeout = real; };
  });
  try {
    await fedo.page.locator(`${PM} td`).first().click();
    await clickBeside(FIRST);
    await wait(700);
    await settled('first words here');
  } finally { await fedo.page.evaluate(() => { window.restoreTimers(); }); }
});
