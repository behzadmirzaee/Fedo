// `<kbd>`, `<sup>`, `<mark>`, `<u>`, `<b>` and `<i>` on the page and in what leaves it (#183).
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { Fedo, SETTLE, wait, withFedo } from '../helpers/app.mjs';
import { exported } from '../helpers/export.mjs';

let fedo;
before(async () => { fedo = await Fedo.start({ files: { 'anchor.md': 'anchor\n' } }); });
after(() => fedo.quit());

let n = 0;
async function opened(markdown) {
  const name = `tags-${++n}.md`;
  fedo.write(name, markdown);
  await fedo.open(name);
  return name;
}
const tagTexts = () => fedo.page.evaluate(() => [...document.querySelectorAll('.pane.active .ProseMirror [data-nv-tag]')].map((el) => `${el.tagName.toLowerCase()}:${el.textContent}`));

test('the tags are shown for what they mean, also in headings, lists, quotes and tables (#183)', async () => {
  await opened('# <kbd>Ctrl</kbd>\n\nx<sup>2</sup> <u>u</u> <b>b</b> <i>i</i>\n\n* <mark>m</mark>\n\n> <kbd>Q</kbd>\n\n| <kbd>F1</kbd> |\n| --- |\n| <mark>c</mark> |\n');
  assert.deepEqual(await tagTexts(), ['kbd:Ctrl', 'sup:2', 'u:u', 'b:b', 'i:i', 'mark:m', 'kbd:Q', 'kbd:F1', 'mark:c']);
  assert.equal(await fedo.count('.nv-raw-html'), 0);
  const outline = await fedo.page.evaluate(() => document.querySelector('.outline-item')?.textContent ?? '');
  assert.match(outline, /Ctrl/);
});

test('a tag with an attribute, an open one and a nested one stay HTML (#183)', async () => {
  await opened('<kbd class="x">a</kbd> and <b><i>c</i></b> and <u>open\n');
  assert.deepEqual(await tagTexts(), []);
  assert.equal(await fedo.count('.nv-raw-html'), 7);
});

test('two keys that touch stay two after a change (#183)', async () => {
  const name = await opened('<kbd>A</kbd><kbd>B</kbd> x\n');
  await fedo.caretInFirst();
  await fedo.type('y');
  await wait(SETTLE);
  await fedo.save();
  assert.equal(fedo.read(name), '<kbd>A</kbd><kbd>B</kbd> xy\n');
});

test('typing after a tag is outside it, and bold over part of a tag is kept (#183)', async () => {
  const name = await opened('x <mark>one two</mark>\n');
  await fedo.caretInFirst();
  await fedo.type('z');
  assert.deepEqual(await tagTexts(), ['mark:one two']);
  await fedo.key('ArrowLeft');
  for (let i = 0; i < 3; i++) await fedo.key('Shift+ArrowLeft');
  await fedo.key('Control+b');
  await wait(SETTLE);
  const page = await fedo.html();
  await fedo.save();
  await fedo.reopen(name);
  assert.equal(await fedo.text(), 'x one twoz');
  assert.equal(await fedo.count('.nv-raw-html'), 0, fedo.read(name));
  assert.equal(await fedo.count('strong'), 1, `${page}\n${fedo.read(name)}`);
  assert.deepEqual((await tagTexts()).join(' ').replaceAll('mark:', ''), 'one  two'.replace('  ', ' '));
});

test('a key does not push the lines apart (#183)', async () => {
  const words = 'some words that fill the line and go on '.repeat(6);
  const heights = [];
  for (const key of ['Ctrl', '<kbd>Ctrl</kbd>', '<mark>Ctrl</mark>', '<sup>Ctrl</sup>']) {
    await opened(`${words}${key} ${words}\n`);
    heights.push(await fedo.page.evaluate(() => document.querySelector('.pane.active .ProseMirror > p').getBoundingClientRect().height));
  }
  assert.deepEqual(heights, heights.map(() => heights[0]));
});

test('keys in a Persian line keep their order (#183)', async () => {
  await opened('برای ذخیره <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>S</kbd> را بزنید\n');
  const lefts = await fedo.page.evaluate(() => [...document.querySelectorAll('.pane.active .ProseMirror kbd')].map((key) => key.getBoundingClientRect().left));
  assert.equal(lefts.length, 3);
  assert.deepEqual(lefts, lefts.toSorted((a, b) => a - b));
});

test('copied text holds the tags for other apps, and pasting it gives them back (#183)', async () => {
  await opened('x <kbd>Ctrl</kbd> <b>b</b>\n');
  await fedo.caretInFirst();
  const html = await fedo.page.evaluate(() => {
    const editor = document.querySelector('.pane.active .ProseMirror');
    getSelection().selectAllChildren(editor.querySelector('p'));
    return new Promise((done) => {
      setTimeout(() => {
        const data = new DataTransfer();
        editor.dispatchEvent(new ClipboardEvent('copy', { clipboardData: data, bubbles: true, cancelable: true }));
        done(data.getData('text/html'));
      }, 100);
    });
  });
  assert.match(html, /<kbd[^>]*>Ctrl<\/kbd> <b[^>]*>b<\/b>/);
  const name = await opened('y\n');
  await fedo.caretInFirst();
  await fedo.page.evaluate((copied) => {
    const data = new DataTransfer();
    data.setData('text/html', `${copied}<p><b>web</b></p>`);
    document.querySelector('.pane.active .ProseMirror').dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
  }, html);
  await wait(SETTLE);
  await fedo.save();
  assert.match(fedo.read(name), /<kbd>Ctrl<\/kbd> <b>b<\/b>[^]*\*\*web\*\*/);
});

test('the exported page shows the tags, with keys in order in a Persian line (#183)', withFedo({ files: { 'a.md': 'برای ذخیره <kbd>Ctrl</kbd> + <kbd>S</kbd> را <mark>بزنید</mark> x<sup>2</sup> <u>u</u> <b>b</b>\n' } }, async (own) => {
  const page = await exported(own, () => ({
    tags: [...document.querySelectorAll('[data-nv-tag]')].map((el) => el.tagName),
    lefts: [...document.querySelectorAll('kbd')].map((key) => key.getBoundingClientRect().left),
    mark: getComputedStyle(document.querySelector('mark')).backgroundColor,
    shadow: getComputedStyle(document.querySelector('kbd')).boxShadow,
  }));
  assert.deepEqual(page.tags, ['KBD', 'KBD', 'MARK', 'SUP', 'U', 'B']);
  assert.ok((page.lefts[0] ?? 0) < (page.lefts[1] ?? 0), 'Ctrl is left of S');
  assert.equal(page.mark, 'rgb(255, 239, 158)');
  assert.notEqual(page.shadow, 'none');
}));
