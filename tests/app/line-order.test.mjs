// Numbers, brackets and links in Persian lines, in the order they stand on the screen (#249, #255).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SETTLE, wait, withFedo } from '../helpers/app.mjs';
import { exported } from '../helpers/export.mjs';

/** the Latin letters, digits and signs of each line from left to right, without spaces; runs in the page */
const linesFromLeft = (selector = 'p, h2') => [...document.querySelectorAll(selector)].map((line) => {
  const walker = document.createTreeWalker(line, NodeFilter.SHOW_TEXT);
  const range = document.createRange(), letters = [];
  while (walker.nextNode()) {
    const node = walker.currentNode;
    for (let at = 0; at < node.length; at++) {
      range.setStart(node, at); range.setEnd(node, at + 1);
      const rect = range.getBoundingClientRect();
      if (/[^\s\u0620-\u06d3\u200c]/.test(node.data[at]) && rect.width) letters.push([rect.left, node.data[at]]);
    }
  }
  return letters.sort((a, b) => a[0] - b[0]).map(([, letter]) => letter).join('');
}).filter(Boolean);
const editorLines = (fedo) => fedo.page.evaluate(`(${linesFromLeft})('.pane.active .ProseMirror :is(p, h2)')`);
const sourceLines = (fedo) => fedo.page.evaluate(`(${linesFromLeft})('.pane.active .source .cm-line')`);

const NUMBERS = [
  'شماره `۰۹۱۲ ۳۴۵ ۶۷۸۹` در صفحه',
  '## سرتیتر `(۰۲۱) ۸۸۷۷ ۶۶۵۵` اینجا',
  'کد `تلفن: ۰۹۱۲ ۳۴۵ ۶۷۸۹` در صفحه',
  'بازه `۱۸ - ۳۰` در صفحه',
].join('\n\n') + '\n';
const NUMBERS_SHOWN = ['۰۹۱۲۳۴۵۶۷۸۹', '(۰۲۱)۸۸۷۷۶۶۵۵', '۰۹۱۲۳۴۵۶۷۸۹:', '۳۰-۱۸'];

test('a phone number in inline code keeps its order: page, source view, export (#249)', withFedo({ files: { 'a.md': NUMBERS } }, async (fedo) => {
  assert.deepEqual(await editorLines(fedo), NUMBERS_SHOWN);
  assert.deepEqual(await exported(fedo, linesFromLeft), NUMBERS_SHOWN);
  await fedo.key('Control+/');
  await wait(SETTLE);
  assert.deepEqual((await sourceLines(fedo)).map((line) => line.replace(/[`#]/g, '')), NUMBERS_SHOWN);
  assert.deepEqual(fedo.errors, []);
}));

const SOURCES = [
  'این قطعه را زنده اجرا کرد ([Pitchfork, 2019](https://a.com)).',
  'این قطعه را زنده اجرا کرد (Pitchfork, 2019).',
  'این قطعه را زنده اجرا کرد (**Pitchfork**, 2019).',
  'منبع: [2019 Pitchfork](https://a.com) را ببینید',
  '## مورد (width: 100%) در عنوان',
  'نسخه React: 19',
].join('\n\n') + '\n';
// letter by letter, a closing bracket of the Persian line stands on its left
const SOURCES_SHOWN = ['.)Pitchfork,2019(', '.)Pitchfork,2019(', '.)Pitchfork,2019(', '2019Pitchfork:', ')width:100%(', '19:React'];

test('a name and a year in brackets stay together: page and export (#255)', withFedo({ files: { 'a.md': SOURCES } }, async (fedo) => {
  assert.deepEqual(await editorLines(fedo), SOURCES_SHOWN);
  assert.deepEqual(await exported(fedo, linesFromLeft), SOURCES_SHOWN);
  assert.deepEqual(fedo.errors, []);
}));

test('the mouse selects a name and a year in brackets as they stand on the screen (#255)', withFedo({ files: { 'a.md': SOURCES } }, async (fedo) => {
  const place = (letter, side) => fedo.page.evaluate(([one, edge]) => {
    const line = document.querySelectorAll('.pane.active .ProseMirror p')[1];
    const walker = document.createTreeWalker(line, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const at = walker.currentNode.data.indexOf(one);
      if (at < 0) continue;
      const range = document.createRange();
      range.setStart(walker.currentNode, at); range.setEnd(walker.currentNode, at + 1);
      const rect = range.getBoundingClientRect();
      return { x: edge === 'left' ? rect.left + 1 : rect.right - 1, y: rect.top + rect.height / 2 };
    }
    return null;
  }, [letter, side]);
  const from = await place('t', 'left'), to = await place('1', 'right');
  await fedo.page.mouse.move(from.x, from.y);
  await fedo.page.mouse.down();
  await fedo.page.mouse.move(to.x, to.y, { steps: 6 });
  await fedo.page.mouse.up();
  assert.equal(await fedo.page.evaluate(() => getSelection().toString()), 'tchfork, 201');
  assert.deepEqual(fedo.errors, []);
}));
