// Several lines in one table cell: shown, typed and pasted, and the table is the same after opening the file again.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { Fedo, SETTLE, wait } from '../helpers/app.mjs';

const TABLE = '| a | b |\n| - | - |\n| one | two |\n| three | four |\n';
const CELL = '.pane.active .ProseMirror :is(th, td)';

let fedo;
before(async () => { fedo = await Fedo.start({ files: { 'anchor.md': 'anchor\n' } }); });
after(async () => { await fedo.quit(); assert.deepEqual(fedo.errors, []); });

let n = 0;
async function openTable(content = TABLE) {
  const name = `table-${++n}.md`;
  fedo.write(name, content);
  await fedo.open(name);
  return name;
}
const caretIn = async (cell) => { await fedo.page.locator(CELL).nth(cell).click(); await fedo.key('End'); };
const cells = () => fedo.page.evaluate((selector) => [...document.querySelectorAll(selector)].map((cell) => cell.innerText), CELL);
const paste = (data) => fedo.page.evaluate((all) => {
  const clipboardData = new DataTransfer();
  for (const [type, value] of Object.entries(all)) clipboardData.setData(type, value);
  document.activeElement.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }));
}, data);
/** the cells now, after making sure they are the same once the file is opened again */
async function saved(name) {
  await wait(SETTLE);
  const now = await cells();
  await fedo.save();
  await fedo.reopen(name);
  assert.deepEqual(await cells(), now, fedo.read(name));
  assert.equal(await fedo.count('.milkdown-table-block'), 1);
  return now;
}

test('<br> is a line break in a cell and outside a table, not code (#182)', async () => {
  await openTable('| a |\n| - |\n| one<br>two<br/>`<br>` |\n\nthree<br>four\n');
  assert.deepEqual(await cells(), ['a', 'one\ntwo\n<br>']);
  assert.equal(await fedo.count('.nv-raw-html'), 0);
  assert.equal(await fedo.page.locator('.pane.active .ProseMirror > p').first().innerText(), 'three\nfour');
});

for (const [where, cell] of [['a cell', 2], ['the header', 0]]) {
  test(`Shift+Enter in ${where} starts a new line of it (#182)`, async () => {
    const name = await openTable();
    await caretIn(cell);
    await fedo.key('Shift+Enter');
    await fedo.key('Shift+Enter');
    await fedo.type('new');
    const now = await saved(name);
    assert.equal(now.length, 6);
    assert.match(now[cell], /^\w+\n\nnew$/);
    assert.match(fedo.read(name), /<br><br>new/);
  });
}

test('a line that ends in a break has a little more room below it (#182)', async () => {
  await openTable('| a |\n| - |\n| one<br>two<br><br>three |\n');
  const { rows, line } = await fedo.page.evaluate(() => {
    const cell = document.querySelector('.pane.active .ProseMirror td > p');
    const texts = [...cell.childNodes].filter((node) => node.nodeType === Node.TEXT_NODE);
    const middle = (node) => { const range = document.createRange(); range.selectNodeContents(node); const box = range.getBoundingClientRect(); return box.top + box.height / 2; };
    return { rows: texts.map(middle), line: parseFloat(getComputedStyle(cell).lineHeight) };
  });
  const [toTwo, toThree] = [rows[1] - rows[0] - line, rows[2] - rows[1] - 2 * line];
  assert.ok(toTwo > 3 && toTwo < 6, String(toTwo));
  assert.ok(Math.abs(toThree - 2 * toTwo) < 1, String(toThree));
});

test('the arrow keys go through every line of a cell, also an empty one (#182)', async () => {
  const name = await openTable('| a | b |\n| - | - |\n| one<br>two<br><br>four<br> | x |\n');
  await fedo.page.locator(CELL).nth(2).click({ position: { x: 20, y: 16 } });
  for (const letter of 'ABCDE') { await fedo.key('End'); await fedo.type(letter); await fedo.key('ArrowDown'); await wait(60); }
  await wait(SETTLE);
  await fedo.save();
  assert.equal(fedo.read(name).split('\n')[2], '| oneA<br>twoB<br>C<br>fourD<br>E | x |');
});

test('Shift+Enter in a small heading stays (#182)', async () => {
  fedo.write('heading.md', '### one\n');
  await fedo.open('heading.md');
  await fedo.page.locator('.pane.active .ProseMirror h3').click();
  await fedo.key('End');
  await fedo.key('Shift+Enter');
  await fedo.type('two');
  await wait(SETTLE);
  await fedo.save();
  assert.equal(fedo.read('heading.md'), '### one<br>two\n');
});

const PASTED = {
  'lines of text': [{ 'text/plain': 'x\ny\nz' }, 'onex\ny\nz'],
  'text with an empty line': [{ 'text/plain': 'x\n\ny' }, 'onex\ny'],
  'lists, tasks and code': [{ 'text/plain': '- x\n- y\n\n3. z\n4. w\n\n- [ ] p\n- [x] q\n\n```js\nr;\n\ns;\n```' }, 'one• x\n• y\n3. z\n4. w\n☐ p\n☑ q\nr;\ns;'],
  'one item of a list': [{ 'text/plain': '- x' }, 'onex'],
  'one word': [{ 'text/plain': 'x' }, 'onex'],
  'paragraphs of a web page': [{ 'text/html': '<p>x</p><p>y</p>', 'text/plain': '-' }, 'onex\ny'],
  'a break of a web page': [{ 'text/html': 'x<br>y', 'text/plain': '-' }, 'onex\ny'],
  'a list of a web page': [{ 'text/html': '<ul><li>x<ul><li>y</li></ul></li></ul><ol start="3"><li>z</li></ol>', 'text/plain': '-' }, 'one• x\n• y\n3. z'],
  'code from VS Code': [{ 'text/plain': '# x | y\n- z', 'vscode-editor-data': '{"mode":"python"}' }, 'one# x | y\n- z'],
};
for (const [what, [data, expected]] of Object.entries(PASTED)) {
  test(`pasted into a cell, it stays there: ${what} (#182)`, async () => {
    const name = await openTable();
    await caretIn(2);
    await paste(data);
    assert.deepEqual(await saved(name), ['a', 'b', expected, 'two', 'three', 'four']);
  });
}

test('a paste into a cell is one step to undo (#182)', async () => {
  await openTable();
  await caretIn(2);
  await paste({ 'text/plain': 'x\n\ny' });
  await wait(SETTLE);
  await fedo.key('Control+z');
  assert.deepEqual(await cells(), ['a', 'b', 'one', 'two', 'three', 'four']);
});

const COPIED = {
  breaks: ['x<br>y', 'x\ny'],
  paragraphs: ['<p>x</p><p>y</p>', 'x\ny'],
  'a list': ['<ul><li>x</li><li>y</li></ul>', '• x\n• y'],
  'a heading and numbers': ['<div><h3>x</h3><ol><li>y</li><li>z</li></ol></div>', 'x\n1. y\n2. z'],
  'one paragraph': ['<p>x <b>y</b></p>', 'x y'],
};
for (const [what, [cell, expected]] of Object.entries(COPIED)) {
  test(`a pasted table keeps its columns: a cell with ${what} (#182)`, async () => {
    const name = `copied-${++n}.md`;
    fedo.write(name, 'first\n');
    await fedo.open(name);
    await fedo.caretInFirst();
    await fedo.key('Enter');
    await paste({ 'text/html': `<table><tr><td>a</td><td>b</td></tr><tr><td>${cell}</td><td>z</td></tr></table>`, 'text/plain': '-' });
    assert.deepEqual(await saved(name), ['a', 'b', expected, 'z']);
  });
}

/** the cell the caret is in, and the cells that are selected */
const caretCell = () => fedo.page.evaluate((selector) => {
  const all = [...document.querySelectorAll(selector)];
  const at = getSelection();
  return { caret: at.isCollapsed ? all.findIndex((cell) => cell.contains(at.focusNode)) : -1, focused: document.activeElement.matches('.ProseMirror'),
    selected: document.querySelectorAll('.pane.active .ProseMirror .ProseMirror-selectednode, .pane.active .ProseMirror .selectedCell').length };
}, CELL);

test('a click on an empty cell puts the caret in it, also in the header; a full one is selected (#247)', async () => {
  const name = await openTable('top\n\n| a |  |\n| - | - |\n| one |  |\n\nend\n');
  for (const cell of [3, 1]) {
    await fedo.page.locator('.pane.active .ProseMirror > p').first().click();
    await fedo.page.locator(CELL).nth(cell).click();
    await wait(80);
    assert.deepEqual(await caretCell(), { caret: cell, focused: true, selected: 0 });
    await fedo.type(`new${cell}`);
  }
  await fedo.page.locator(CELL).nth(2).click();
  await wait(80);
  assert.equal((await caretCell()).selected, 1);
  assert.deepEqual(await saved(name), ['a', 'new1', 'one', 'new3']);
});

test('dragging from an empty cell still selects cells (#247)', async () => {
  await openTable('| a | b |\n| - | - |\n|  | two |\n|  | four |\n');
  const from = await fedo.page.locator(CELL).nth(2).boundingBox(), to = await fedo.page.locator(CELL).nth(5).boundingBox();
  await fedo.page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await fedo.page.mouse.down();
  await fedo.page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 8 });
  await fedo.page.mouse.up();
  await wait(80);
  assert.equal((await caretCell()).selected, 4);
  // and a click on an empty one ends that
  await fedo.page.locator(CELL).nth(2).click();
  await wait(80);
  assert.deepEqual(await caretCell(), { caret: 2, focused: true, selected: 0 });
});
