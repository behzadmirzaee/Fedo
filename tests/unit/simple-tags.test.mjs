// `<kbd>`, `<sup>`, `<mark>`, `<u>`, `<b>` and `<i>` in a line of text (#183).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import '../helpers/ts.mjs';

const { readSimpleTags, settleSimpleTags, withoutSimpleTags } = await import('../../renderer/src/simple-tags.ts');
const { countWords } = await import('../../renderer/src/markdown-text.ts');
const { contrast, themePalette } = await import('../../renderer/src/contrast.ts');

const text = (value) => ({ type: 'text', value });
const html = (value) => ({ type: 'html', value });
const around = (type, ...children) => ({ type, children: children.map((child) => (typeof child === 'string' ? text(child) : child)) });
const tag = (name, turn, ...children) => ({ ...around('simpleTag', ...children), tag: name, turn });
const run = (change, ...children) => { const tree = around('root', around('paragraph', ...children)); change(tree); return tree.children[0].children; };
const br = { type: 'break' };

test('a simple tag around words is read; two that touch stay two (#183)', () => {
  assert.deepEqual(run(readSimpleTags, 'x', html('<sup>'), '2', html('</sup>')), [text('x'), tag('sup', 0, '2')]);
  const key = (name) => [html('<kbd>'), name, html('</kbd>')];
  assert.deepEqual(run(readSimpleTags, ...key('A'), ...key('B'), ...key('C')), [tag('kbd', 0, 'A'), tag('kbd', 1, 'B'), tag('kbd', 0, 'C')]);
  assert.deepEqual(run(readSimpleTags, html('<mark>'), 'a', br, 'b', html('</mark>')), [tag('mark', 0, 'a', br, 'b')]);
});

test('a tag the page cut at a line break is one again, and two tags on two lines stay two (#183)', () => {
  assert.deepEqual(run(settleSimpleTags, tag('mark', 0, 'a'), br, tag('mark', 0, 'b')), [tag('mark', 0, 'a', br, 'b')]);
  const lines = [html('<kbd>'), 'a', html('</kbd>'), br, html('<kbd>'), 'b', html('</kbd>')];
  assert.deepEqual(run(readSimpleTags, ...lines), [tag('kbd', 0, 'a'), br, tag('kbd', 1, 'b')]);
});

test('an open, nested or empty tag, and one with an attribute, stay HTML (#183)', () => {
  for (const kept of [
    [html('<kbd>'), text('a')], [text('a'), html('</kbd>')], [html('<kbd>'), html('</kbd>')], [html('<b>'), text(' a'), html('</b>')],
    [html('<kbd class="x">'), text('a'), html('</kbd>')], [html('<b>'), html('<i>'), text('a'), html('</i>'), html('</b>')],
    [html('<kbd>'), around('strong', 'a'), html('</kbd>')],
  ]) assert.deepEqual(run(readSimpleTags, ...kept), kept);
});

test('a tag is written around words alone, inside bold and without spaces at its edges (#183)', () => {
  assert.deepEqual(run(settleSimpleTags, tag('kbd', 0, 'a ', around('strong', 'b'))), [tag('kbd', 0, 'a'), text(' '), around('strong', tag('kbd', 0, 'b'))]);
  assert.deepEqual(run(settleSimpleTags, tag('mark', 0, ' a', br, 'b', br)), [text(' '), tag('mark', 0, 'a', br, 'b'), br]);
  assert.deepEqual(run(settleSimpleTags, tag('mark', 0, ' ')), [text(' ')]);
});

test('the names of the tags are not words of the document (#183)', () => {
  assert.equal(withoutSimpleTags('<kbd>Ctrl</kbd> H<sub>2</sub>O `<b>a</b>` \\<b>a</b> <b class="x">c</b>'), 'Ctrl H2O `<b>a</b>` \\<b>a</b> <b class="x">c</b>');
  assert.equal(countWords('کلید <kbd>Ctrl</kbd> و x<sup>2</sup>\n').words, 4);
});

test('<mark> stands out from the page and its text is readable in every theme of the gallery (#183)', () => {
  const channels = (hex) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));
  const distance = (a, b) => Math.hypot(...channels(a).map((value, i) => value - channels(b)[i]));
  const themes = JSON.parse(readFileSync(new URL('../../renderer/src/mt-themes.json', import.meta.url), 'utf8'));
  assert.ok(themes.length > 100);
  const bad = themes.map(([id, , dark, bg, main, sub, subAlt, words, error]) => ({ id, ...themePalette({ dark: Boolean(dark), bg, main, sub, subAlt, text: words, error }) }))
    .filter(({ bg, fg, mark }) => contrast(fg, mark) < 4.5 || distance(mark, bg) < 25);
  assert.deepEqual(bad.map(({ id, bg, fg, mark }) => `${id} ${bg} ${fg} ${mark} ${contrast(fg, mark).toFixed(1)} ${distance(mark, bg).toFixed(0)}`), []);
});
