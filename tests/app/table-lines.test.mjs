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
