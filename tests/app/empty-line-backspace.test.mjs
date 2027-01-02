// Backspace in an empty line below a divider, a picture or a table (#253).
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { Fedo, SETTLE, wait } from '../helpers/app.mjs';
import { picture } from '../helpers/picture.mjs';

let fedo;
before(async () => { fedo = await Fedo.start({ files: { 'anchor.md': 'anchor\n', 'p.png': picture() }, open: ['anchor.md'] }); });
after(async () => { await fedo.quit(); assert.deepEqual(fedo.errors, []); });

let n = 0;
async function openText(content) {
  const name = `line-${++n}.md`;
  fedo.write(name, content);
  await fedo.open(name);
  return name;
}
/** an empty paragraph outside tables */
const EMPTY = '.pane.active .ProseMirror p:not(:is(td, th) p):has(> br.ProseMirror-trailingBreak:only-child)';
const caretInEmpty = async (at = 0) => { await fedo.page.locator(EMPTY).nth(at).click(); await wait(60); };
const saved = async (name) => { await wait(SETTLE); await fedo.save(); return fedo.read(name); };
const TABLE = '| a | b |\n| - | - |\n| one | two |';

for (const [what, block, selector] of [
  ['a divider', '---', 'hr'], ['a picture', '![](p.png)', '.milkdown-image-block'], ['a table', TABLE, '.milkdown-table-block'],
]) {
  test(`it takes the empty line below ${what} first, then the block; Ctrl+Z brings the line back (#253)`, async () => {
    const name = await openText(`top\n\n${block}\n\n<br />\n\nbottom\n`);
    await caretInEmpty();
    await fedo.key('Backspace');
    await wait(80);
    assert.equal(await fedo.page.locator(EMPTY).count(), 0);
    assert.equal(await fedo.count(selector), 1);
    await fedo.key('Control+z');
    await wait(80);
    assert.equal(await fedo.page.locator(EMPTY).count(), 1);
    await caretInEmpty();
    await fedo.key('Backspace');
    await wait(80);
    await fedo.key('Backspace');
    await wait(80);
    assert.equal(await fedo.count(selector), 0);
    assert.equal(await saved(name), 'top\n\nbottom\n');
  });
}

test('the same between two dividers, in a quote and in a list item (#253)', async () => {
  for (const content of ['---\n\n<br />\n\n---\n\nend\n', '> top\n>\n> ---\n>\n> <br />\n>\n> bottom\n\nend\n', '* top\n\n  ---\n\n  <br />\n\n  bottom\n\nend\n']) {
    await openText(content);
    const dividers = await fedo.count('hr');
    await caretInEmpty();
    await fedo.key('Backspace');
    await wait(80);
    assert.equal(await fedo.page.locator(EMPTY).count(), 0, content);
    assert.equal(await fedo.count('hr'), dividers, content);
  }
});

test('with text in the line, Backspace at its start keeps the text and the divider', async () => {
  await openText('top\n\n---\n\nwords\n');
  await fedo.page.locator('.pane.active .ProseMirror > p').nth(1).click();
  await fedo.key('Home');
  await fedo.key('Backspace');
  await wait(80);
  assert.match(await fedo.text(), /words/);
  assert.equal(await fedo.count('hr'), 1);
});
