// `~` in the text: a mark, or just «about».
import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../helpers/ts.mjs';

const { readTildes, settleTildes, struckSize, tildesAreHarmless } = await import('../../renderer/src/tildes.ts');
const text = (value) => ({ type: 'text', value });
const around = (type, ...children) => ({ type, children: children.map((child) => (typeof child === 'string' ? text(child) : child)) });

test('a «~» with nothing to pair with is plain text (#173)', () => {
  for (const line of ['~5 MB', 'about ~5 MB and ~10 MB', 'از ~۵ تا ~۱۰', '~/a and ~/b', '~100,~200', 'x~(i+1)~ y', 'a ~ b ~ c', 'one ~~ two', '~~5 and ~6']) assert.equal(tildesAreHarmless([text(line)]), true, line);
});

test('a «~» that Markdown would read as a mark is not (#173)', () => {
  for (const line of ['~a~', 'H~2~O', '~a b~ c', 'a~b c~d', '~~a~~', '~~~', '~~~js', 'x ~(i)~ y']) assert.equal(tildesAreHarmless([text(line)]), false, line);
});

test('the marks of the paragraph count too (#173)', () => {
  assert.equal(tildesAreHarmless([text('H'), around('subscript', '2'), text('O is ~5 g')]), true);
  assert.equal(tildesAreHarmless([around('delete', 'old'), text(' is ~5 g')]), true);
  assert.equal(tildesAreHarmless([text('~5 of H'), around('subscript', '2'), text('O')]), true);
  assert.equal(tildesAreHarmless([text('~5 of H'), around('subscript', 'a_2'), text('O')]), false);
  assert.equal(tildesAreHarmless([text('a~'), around('subscript', '2')]), false);
  assert.equal(tildesAreHarmless([text('~CO'), around('subscript', '2')]), false);
  assert.equal(tildesAreHarmless([text('~ CO'), around('subscript', '2')]), true);
  assert.equal(tildesAreHarmless([text('~'), around('strong', 'a'), text('~ b')]), false);
});

const deletedAt = (source, ...children) => ({ type: 'root', children: [{ ...around('delete', ...children), position: { start: { offset: source.indexOf('~') } } }] });
const read = (source, ...children) => { const tree = deletedAt(source, ...children); readTildes(tree, source); return tree.children[0]; };

test('one «~» around a word is a subscript, around words it is struck text that keeps its «~» (#147, #173)', () => {
  assert.equal(read('H~2~O', '2').type, 'subscript');
  assert.equal(read('~~2~~', '2').type, 'delete');
  assert.equal(struckSize(read('~~a b~~', 'a b')), 2);
  assert.equal(read('~a b~', 'a b').type, 'delete');
  assert.equal(struckSize(read('~a b~', 'a b')), 1);
  assert.equal(struckSize({ ...around('delete', 'a'), marker: '~' }), 2); // one word left of it: with one «~» it would come back as a subscript
});

test('a subscript is written word by word, inside what it holds (#147)', () => {
  const tree = { type: 'root', children: [around('paragraph', 'x', around('subscript', 'a b', around('strong', 'c d'), { type: 'inlineCode', value: 'e' }))] };
  settleTildes(tree);
  const sub = (value) => around('subscript', value);
  assert.deepEqual(tree.children[0].children, [text('x'), sub('a'), text(' '), sub('b'), around('strong', sub('c'), text(' '), sub('d')), { type: 'inlineCode', value: 'e' }]);
});

test('beside struck text a subscript is written as <sub>, so three «~» never meet (#147)', () => {
  const html = (value) => ({ type: 'html', value });
  const written = (...children) => { const tree = { type: 'root', children: [around('paragraph', ...children)] }; settleTildes(tree); return tree.children[0].children; };
  const sub = (value) => around('subscript', value);
  assert.deepEqual(written(around('delete', 'x', sub('2'))), [around('delete', 'x', html('<sub>'), '2', html('</sub>'))]);
  assert.deepEqual(written(text('H'), sub('2'), around('delete', 'O')), [text('H'), html('<sub>'), text('2'), html('</sub>'), around('delete', 'O')]);
  assert.deepEqual(written(around('delete', 'H', sub('2'), 'O')), [around('delete', 'H', sub('2'), 'O')]);
  assert.deepEqual(written(text('x'), sub('i_1'), text('y'), sub('2')), [text('x'), html('<sub>'), text('i_1'), html('</sub>'), text('y'), sub('2')]);
  assert.deepEqual(written(text('x'), sub('i_1'), text(' y'), sub('2')), [text('x'), sub('i_1'), text(' y'), sub('2')]);
  assert.deepEqual(written(around('delete', 'a'), around('delete', 'b')), [around('delete', 'a', 'b')]);
});

test('<sub> around plain text is a subscript that stays <sub>; around anything else it stays HTML (#147)', () => {
  const html = (value) => ({ type: 'html', value });
  const read = (...children) => { const tree = around('root', ...children); readTildes(tree, ''); return tree.children; };
  assert.deepEqual(read('H', html('<sub>'), 'two words', html('</sub>'), 'O'), [text('H'), { type: 'subscript', html: true, children: [text('two words')] }, text('O')]);
  for (const kept of [[html('<sub>'), html('</sub>')], [html('<sub>'), ' ', html('</sub>')], [html('<sub>'), around('strong', 'a'), html('</sub>')], [html('<sub>'), 'a'], [html('<sub class="x">'), 'a', html('</sub>')]]) {
    assert.deepEqual(read(...kept), around('root', ...kept).children);
  }
});
