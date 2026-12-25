// The translator card: «Replace» and «Insert below» keep every part of the document (#146).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SETTLE, until, wait, withFedo } from '../helpers/app.mjs';

/** the translator answers in capitals */
const loudGoogle = (fedo) => fedo.answer('translate:text', (_extra, text) => ({ ok: true, text: String(text).slice(0, 5000).toUpperCase(), src: 'en', alts: [] }));
async function translate(fedo, button) {
  await fedo.key('Alt+t');
  const action = fedo.page.locator('.tr-qa', { hasText: button });
  await action.click({ timeout: 8000 });
  await wait(SETTLE);
}
const selectAll = async (fedo) => { await fedo.page.locator('.pane.active .ProseMirror > *').first().click(); await fedo.key('Control+a'); };
const sentence = (i) => `This is sentence number ${i} of a long text.`;
const LONG = Array.from({ length: 40 }, (_, i) => Array.from({ length: 6 }, (__, k) => sentence(i * 6 + k)).join(' ')).join('\n\n') + '\n';

const REPLACED = [
  ['several paragraphs over 5000 letters', LONG, LONG.toUpperCase()],
  ['one paragraph over 5000 letters', Array.from({ length: 200 }, (_, i) => sentence(i)).join(' ') + '\n', Array.from({ length: 200 }, (_, i) => sentence(i)).join(' ').toUpperCase() + '\n'],
  ['two paragraphs', 'first one\n\nsecond one\n', 'FIRST ONE\n\nSECOND ONE\n'],
  ['a heading and a list', '# Title here\n\n* first item\n* second item\n\n1. one step\n2. two steps\n', '# TITLE HERE\n\n* FIRST ITEM\n* SECOND ITEM\n\n1. ONE STEP\n2. TWO STEPS\n'],
  ['a table', 'top line\n\n| name | size |\n| ---- | ---- |\n| tree | tall |\n', 'TOP LINE\n\n| NAME | SIZE |\n| ---- | ---- |\n| TREE | TALL |\n'],
  ['a wholly bold paragraph', '**bold words**\n', '**BOLD WORDS**\n'],
  ['code between two paragraphs', 'before it\n\n```js\nlet a = 1;\n```\n\nafter it\n', 'BEFORE IT\n\n```js\nlet a = 1;\n```\n\nAFTER IT\n'],
  ['a formula in a sentence', 'the sum $a+b$ is good\n', 'THE SUM $a+b$ IS GOOD\n'],
];
for (const [what, before, after] of REPLACED) {
  test(`replacing ${what} (#146)`, withFedo({ files: { 'a.md': before } }, async (fedo) => {
    await loudGoogle(fedo);
    await selectAll(fedo);
    await translate(fedo, 'Replace');
    await fedo.save();
    assert.equal(fedo.read('a.md'), after);
    await fedo.key('Control+z');
    await wait(SETTLE);
    await fedo.save();
    assert.equal(fedo.read('a.md'), before);
    assert.deepEqual(fedo.errors, []);
  }));
}

test('inserting below gives one paragraph for each (#146)', withFedo({ files: { 'a.md': 'first one\n\nsecond one\n' } }, async (fedo) => {
  await loudGoogle(fedo);
  await selectAll(fedo);
  await translate(fedo, 'Insert below');
  await fedo.save();
  assert.equal(fedo.read('a.md'), 'first one\n\nsecond one\n\nFIRST ONE\n\nSECOND ONE\n');
}));

test('one word is replaced as before, and bold inside a sentence is announced (#146)', withFedo({ files: { 'a.md': 'one tree here\n\nwith **bold** words\n' } }, async (fedo) => {
  await loudGoogle(fedo);
  await fedo.page.locator('.pane.active .ProseMirror > p').first().dblclick({ position: { x: 45, y: 12 } });
  await fedo.key('Alt+t');
  await until(() => fedo.page.locator('.tr-qa').count());
  assert.equal(await fedo.page.locator('.tr-note').count(), 0);
  await fedo.page.locator('.tr-qa', { hasText: 'Replace' }).click();
  await wait(SETTLE);
  await fedo.page.locator('.pane.active .ProseMirror > p').last().click({ clickCount: 3 });
  await fedo.key('Alt+t');
  assert.ok(await until(() => fedo.page.locator('.tr-note').count()));
  await fedo.key('Escape');
  await fedo.save();
  assert.equal(fedo.read('a.md'), 'one TREE here\n\nwith **bold** words\n');
}));

test('nothing changes when a later part fails (#146)', withFedo({ files: { 'a.md': LONG } }, async (fedo) => {
  await fedo.answer('translate:text', (_extra, text) => (text.includes('number 200') ? { ok: false, offline: true } : { ok: true, text: String(text).toUpperCase(), src: 'en', alts: [] }));
  await selectAll(fedo);
  await fedo.key('Alt+t');
  assert.ok(await until(() => fedo.page.locator('.tr-notice').count()));
  assert.equal(await fedo.page.locator('.tr-qa').count(), 0);
}));

test('selected cells of a table are translated in place, whichever way they were selected (#146)', withFedo({ files: { 'a.md': '| one | two | three |\n| --- | --- | ----- |\n| four | five | six |\n| seven | eight | nine |\n' } }, async (fedo) => {
  await loudGoogle(fedo);
  const cell = async (text) => { const { x, y, width, height } = await fedo.page.locator('.pane.active td, .pane.active th', { hasText: new RegExp(`^${text}$`) }).first().boundingBox(); return [x + width / 2, y + height / 2]; };
  const { mouse } = fedo.page;
  await mouse.move(...await cell('nine'));
  await mouse.down();
  await mouse.move(...await cell('six'), { steps: 5 });
  await mouse.move(...await cell('five'), { steps: 8 });
  await mouse.up();
  await translate(fedo, 'Replace');
  await fedo.save();
  assert.equal(fedo.read('a.md').replace(/ +/g, ' ').replace(/-+/g, '-'), '| one | two | three |\n| - | - | - |\n| four | FIVE | SIX |\n| seven | EIGHT | NINE |\n');
}));

/** like Google: finds one language for each request, by most of its letters */
const oneLanguage = (fedo) => fedo.answer('translate:text', (_extra, text, sl, tl) => {
  const count = (letters) => (text.match(letters) ?? []).length;
  const src = sl === 'auto' ? (count(/[\u0620-\u06d3]/g) >= count(/[a-z]/gi) ? 'fa' : 'en') : sl;
  return { ok: true, src, alts: [], text: src === tl ? text : text.split('\n').map((line) => `${tl}(${line})`).join('\n') };
});
const EN = ['The first English paragraph is here.', 'The second one is a little longer than that.', 'And a third.'];
const FA = ['پاراگراف فارسی اول این‌جا است.', 'دومی کمی بلندتر از آن است.', 'و سومی.'];
const inTo = (language) => (text) => `${language}(${text})`;
const MIXED = [
  ['English with one Persian paragraph', [FA[0], ...EN], [FA[0], ...EN.map(inTo('fa'))]],
  ['Persian with one English paragraph', [EN[2], ...FA], [EN[2], ...FA.map(inTo('en'))]],
  ['an English sentence with a Persian word', ['The word سلام means hello.'], [inTo('fa')('The word سلام means hello.')]],
  ['only Persian', FA, FA.map(inTo('en'))],
  ['only English', EN, EN.map(inTo('fa'))],
];
for (const [what, before, after] of MIXED) {
  test(`the direction of ${what} (#159)`, withFedo({ files: { 'a.md': before.join('\n\n') + '\n' } }, async (fedo) => {
    await oneLanguage(fedo);
    await selectAll(fedo);
    await translate(fedo, 'Replace');
    await fedo.save();
    assert.equal(fedo.read('a.md'), after.join('\n\n') + '\n');
    assert.deepEqual(fedo.errors, []);
  }));
}

test('a long English document with a Persian beginning, and a target chosen by hand (#159)', withFedo({ files: { 'a.md': [FA[0], LONG.trim(), FA[1]].join('\n\n') + '\n' }, settings: { trTo: 'fa' } }, async (fedo) => {
  await oneLanguage(fedo);
  await selectAll(fedo);
  await translate(fedo, 'Replace');
  await fedo.save();
  assert.equal(fedo.read('a.md'), [FA[0], ...LONG.trim().split('\n\n').map(inTo('fa')), FA[1]].join('\n\n') + '\n');
}));

test('a Persian sentence that is mostly English names still goes to English (#159)', withFedo({ files: { 'a.md': 'نصب React Native Development Tools روی Windows\n' } }, async (fedo) => {
  await fedo.answer('translate:text', (_extra, text, _sl, tl) => ({ ok: true, src: 'fa', alts: [], text: tl === 'fa' ? text : 'Installing it' }));
  await selectAll(fedo);
  await translate(fedo, 'Replace');
  await fedo.save();
  assert.equal(fedo.read('a.md'), 'Installing it\n');
}));
