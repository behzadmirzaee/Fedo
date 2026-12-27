// Typing and pasting `~`: a subscript (#147), struck text (#174), or just «about» (#173).
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { Fedo, SETTLE, wait } from '../helpers/app.mjs';

const { buildCaption } = createRequire(import.meta.url)('../../electron/telegram/caption.js');
let fedo;
before(async () => { fedo = await Fedo.start({ files: { 'anchor.md': 'anchor\n' } }); });
after(() => fedo.quit());

let n = 0;
/** an empty document with the caret in it */
async function blank() {
  const name = `typed-${++n}.md`;
  fedo.write(name, 'x\n');
  await fedo.open(name);
  await fedo.caretInFirst();
  await fedo.key('Backspace');
  return name;
}
/** the first paragraph, with nothing but its marks */
const page = () => fedo.page.evaluate(() => {
  const read = (node) => [...node.childNodes].map((child) => {
    if (child.nodeType === Node.TEXT_NODE) return child.textContent;
    return /^(SUB|DEL|STRONG|CODE)$/.test(child.tagName) ? `<${child.tagName.toLowerCase()}>${read(child)}</>` : read(child);
  }).join('');
  return read(document.querySelector('.pane.active .ProseMirror > p'));
});
/** saves, opens again and gives the file; the page has to be the same */
async function kept(name) {
  await wait(SETTLE);
  const typed = await page();
  await fedo.save();
  await fedo.reopen(name);
  assert.equal(await page(), typed);
  return fedo.read(name).trim();
}

const TYPED = {
  'H~2~O and x~10~': ['H<sub>2</>O and x<sub>10</>', 'H~2~O and x~10~'],
  'آب H~2~O و x~۱~ است': ['آب H<sub>2</>O و x<sub>۱</> است', 'آب H~2~O و x~۱~ است'],
  '~~H~2~O~~ x': ['<del>H<sub>2</>O</> x', '~~H~2~O~~ x'],
  '~~old~~ and ~~two words~~ x': ['<del>old</> and <del>two words</> x', '~~old~~ and ~~two words~~ x'],
  '~two words~ x': ['~two words~ x', '\\~two words\\~ x'],
  'from ~5 to ~10 MB': ['from ~5 to ~10 MB', 'from ~5 to ~10 MB'],
  'از ~۵ تا ~۱۰': ['از ~۵ تا ~۱۰', 'از ~۵ تا ~۱۰'],
  '~100,~200': ['~100,~200', '~100,~200'],
  '۵~۱۰ و ۲۰~۳۰': ['۵~۱۰ و ۲۰~۳۰', '۵\\~۱۰ و ۲۰\\~۳۰'],
  'cd ~/a and ~/b': ['cd ~/a and ~/b', 'cd ~/a and ~/b'],
  'C:\\PROGRA~1\\x~1': ['C:\\PROGRA~1\\x~1', 'C:\\PROGRA\\~1\\x\\~1'],
  '~5 g CO~2~ x': ['~5 g CO<sub>2</> x', '~5 g CO~2~ x'],
  '`a~b~` x': ['<code>a~b~</> x', '`a~b~` x'],
};
for (const [typed, [shown, file]] of Object.entries(TYPED)) {
  test(`typing ${typed} (#147, #173)`, async () => {
    const name = await blank();
    await fedo.type(typed);
    assert.equal(await page(), shown);
    assert.equal(await kept(name), file);
  });
}

test('what is typed after a subscript is not lowered (#147)', async () => {
  const name = await blank();
  await fedo.type('x~1~yz');
  assert.equal(await page(), 'x<sub>1</>yz');
  assert.equal(await kept(name), 'x~1~yz');
});

test('a subscript at the edge of struck text, or beside it, stays (#147)', async () => {
  for (const [typed, back, select, file] of [['x~2~ y', 2, 2, '~~x<sub>2</sub>~~ y'], ['H~2~O y', 2, 1, 'H<sub>2</sub>~~O~~ y'], ['H~2~O y', 2, 2, '&#x48;~~<sub>2</sub>O~~ y']]) {
    const name = await blank();
    await fedo.type(typed);
    for (let i = 0; i < back; i++) await fedo.key('ArrowLeft');
    for (let i = 0; i < select; i++) await fedo.key('Shift+ArrowLeft');
    await fedo.key('Alt+Shift+5');
    assert.match(await page(), /<del>/);
    assert.equal(await kept(name), file);
  }
});

test('a subscript stays one with a space typed in it, or all of it bold (#147)', async () => {
  const name = await blank();
  await fedo.type('x~ab~ y');
  for (let i = 0; i < 3; i++) await fedo.key('ArrowLeft');
  await fedo.type(' ');
  assert.equal(await page(), 'x<sub>a b</> y');
  await fedo.key('Control+a');
  await fedo.key('Control+b');
  await wait(SETTLE);
  await fedo.save();
  assert.equal(fedo.read(name).trim(), '**x~a~ ~b~ y**');
  await fedo.reopen(name);
  assert.equal(await page(), '<strong>x<sub>a</> <sub>b</> y</>');
});

test('«about» in front of a formula does not strike what is between them out (#173)', async () => {
  const text = '~5 g of H~2~O و ~۵ تا ~۱۰ لیتر C~6~H~12~ و ~~خط H~2~O خورده~~\n';
  assert.equal(await fedo.resave('about-formula.md', text), text);
  assert.equal(await page(), '~5 g of H<sub>2</>O و ~۵ تا ~۱۰ لیتر C<sub>6</>H<sub>12</> و <del>خط H<sub>2</>O خورده</>');
});

test('a subscript of a web page is pasted as one (#147)', async () => {
  const name = await blank();
  await fedo.page.evaluate(() => {
    const data = new DataTransfer();
    data.setData('text/html', '<p>H<sub>2</sub>SO<sub>4</sub> and x<span style="vertical-align: sub">n</span></p>');
    data.setData('text/plain', 'H2SO4 and xn');
    document.querySelector('.pane.active .ProseMirror').dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
  });
  assert.equal(await kept(name), 'H~2~SO~4~ and x~n~');
});

test('a subscript does not push the lines apart (#147)', async () => {
  const words = 'some words that fill the line and go on '.repeat(6);
  const heights = [];
  for (const formula of ['H2O', 'H~2~O']) {
    const name = `lines-${formula}.md`;
    fedo.write(name, `${words}${formula} ${words}\n`);
    await fedo.open(name);
    heights.push(await fedo.page.evaluate(() => document.querySelector('.pane.active .ProseMirror > p').getBoundingClientRect().height));
  }
  assert.equal(heights[0], heights[1]);
});

test('the preview in Telegram shows a formula without its «~» (#147)', () => {
  const caption = buildCaption({ md: '# عنوان\n\nآب H~2~O است، از ~5 تا ~10 لیتر و \\~a\\~\n', fileName: 'a.md', savedAt: new Date(2026, 0, 1) });
  assert.ok(JSON.stringify(caption).includes('آب H2O است، از ~5 تا ~10 لیتر و ~a~'), JSON.stringify(caption));
});

test('the word count in Telegram leaves the names of simple tags out (#183)', () => {
  const caption = buildCaption({ md: 'press <kbd>Ctrl</kbd> now\n', fileName: 'a.md', savedAt: new Date(2026, 0, 1) });
  assert.match(caption, /press Ctrl now/);
  assert.match(caption, /3 words/);
});

for (const keys of ['Alt+Shift+5', 'Control+Alt+x']) {
  test(`${keys} strikes the selection out, and gives it back (#174)`, async () => {
    await blank();
    await fedo.type('word');
    await fedo.key('Shift+Home');
    await fedo.key(keys);
    assert.equal(await page(), '<del>word</>');
    await fedo.key(keys);
    assert.equal(await page(), 'word');
  });
}
