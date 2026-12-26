// Up and down go one line at a time, also from an empty line made with Shift+Enter.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { Fedo, wait } from '../helpers/app.mjs';

let fedo;
before(async () => { fedo = await Fedo.start({ files: { 'anchor.md': 'anchor\n' } }); });
after(async () => { await fedo.quit(); assert.deepEqual(fedo.errors, []); });

const TEXTS = {
  'a paragraph': ['one\\\ntwo\\\n\\\nfour\\\nfive\n\nnext\n', 'p'],
  'a Persian paragraph': ['یک\\\nدو\\\n\\\nچهار\\\nپنج\n\nبعدی\n', 'p'],
  'a heading': ['one\\\ntwo\\\n\\\nfour\\\nfive\n---\n\nnext\n', 'h2'],
  'a list item': ['* one\\\n  two\\\n  \\\n  four\\\n  five\n* next\n', 'li p'],
  'a quote': ['> one\\\n> two\\\n> \\\n> four\\\n> five\n\nnext\n', 'blockquote p'],
  'a table cell': ['| a |\n| - |\n| one<br>two<br><br>four<br>five |\n', 'td'],
};
/** the line the caret, or the moving end of the selection, is on */
const line = () => fedo.page.evaluate(() => {
  const { focusNode, focusOffset } = getSelection();
  const block = (focusNode instanceof Element ? focusNode : focusNode.parentElement).closest('p, h2');
  const range = document.createRange();
  range.setStart(block, 0);
  range.setEnd(focusNode, focusOffset);
  return range.cloneContents().querySelectorAll('br').length;
});
async function press(keys) {
  const lines = [];
  for (const key of keys) { await fedo.key(key); await wait(60); lines.push(await line()); }
  return lines;
}
const times = (n, key) => Array(n).fill(key);

let n = 0;
for (const [where, [content, block]] of Object.entries(TEXTS)) {
  test(`up and down do not skip or stay on an empty line: ${where} (#184)`, async () => {
    const name = `lines-${++n}.md`;
    fedo.write(name, content);
    await fedo.open(name);
    await fedo.page.locator(`.pane.active .ProseMirror ${block}`).first().click({ position: { x: 14, y: 16 } });
    await fedo.key('Home');
    await wait(60);
    assert.deepEqual(await press([...times(4, 'ArrowDown'), ...times(4, 'ArrowUp')]), [1, 2, 3, 4, 3, 2, 1, 0]);
    assert.deepEqual(await press([...times(3, 'Shift+ArrowDown'), ...times(3, 'Shift+ArrowUp')]), [1, 2, 3, 2, 1, 0]);
    // the same from the end of every line, next to the break
    await fedo.key('End');
    const ends = [];
    for (let i = 0; i < 4; i++) { ends.push(...await press(['ArrowDown'])); await fedo.key('End'); }
    assert.deepEqual(ends, [1, 2, 3, 4]);
    assert.deepEqual(await press(times(4, 'ArrowUp')), [3, 2, 1, 0]);
    await fedo.key('Home');
    // from the empty line itself, the selection starts there
    await press(times(2, 'ArrowDown'));
    await press(times(2, 'Shift+ArrowDown'));
    assert.match(await fedo.page.evaluate(() => getSelection().toString()), /^\n\S+\n?$/);
  });
}
