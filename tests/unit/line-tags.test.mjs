// Line breaks written as `<br>`, and what copying and counting make of them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../helpers/ts.mjs';

const { outsideCode, readLineTags, replaceLineTags, writeLineTags } = await import('../../renderer/src/line-tags.ts');
const { countWords, plainForClipboard } = await import('../../renderer/src/markdown-text.ts');
const { sourceHeadings } = await import('../../renderer/src/heading-nav.ts');

const text = (value) => ({ type: 'text', value });
const html = (value) => ({ type: 'html', value });
const br = (tag) => ({ type: 'break', data: { tag } });
const root = (...children) => ({ type: 'root', children });
const read = (block) => { readLineTags(root(block)); return block.children; };
const written = (block) => { writeLineTags(root(block)); return block.children; };

test('a tag in a line is a break that remembers how it was written (#182)', () => {
  for (const tag of ['<br>', '<br/>', '<br />', '<BR>']) assert.deepEqual(read({ type: 'tableCell', children: [text('a'), html(tag), text('b')] }), [text('a'), br(tag), text('b')]);
  assert.deepEqual(read({ type: 'tableCell', children: [html('<br>')] }), [br('<br>')]);
});

test('other tags, and the sign for an empty line, stay as they are (#182)', () => {
  assert.deepEqual(read({ type: 'paragraph', children: [html('<br />')] }), [html('<br />')]);
  assert.deepEqual(read({ type: 'blockquote', children: [html('<br>')] }), [html('<br>')]);
  assert.deepEqual(read({ type: 'paragraph', children: [html('<kbd>'), text('K'), html('</kbd>')] }), [html('<kbd>'), text('K'), html('</kbd>')]);
});

test('no line of a cell is ever a line of the file (#182)', () => {
  const strong = (...children) => ({ type: 'strong', children });
  assert.deepEqual(written({ type: 'tableCell', children: [text('a \r\n b'), { type: 'break' }, strong(text('c\nd')), html('<kbd\nclass="x">')] }),
    [text('a'), html('<br>'), text('b'), html('<br>'), strong(text('c'), html('<br>'), text('d')), html('<kbd class="x">')]);
});

test('a small heading is one line too, a paragraph is not (#182)', () => {
  assert.deepEqual(written({ type: 'heading', depth: 3, children: [text('a'), { type: 'break' }] }), [text('a'), html('<br>')]);
  assert.deepEqual(written({ type: 'heading', depth: 2, children: [text('a'), { type: 'break' }] }), [text('a'), { type: 'break' }]);
  assert.deepEqual(written({ type: 'paragraph', children: [text('a\nb')] }), [text('a\nb')]);
});

test('a tag in code or after a «\\» is text (#182)', () => {
  assert.equal(replaceLineTags('a <br> b `<br>` c\\<br> ``x ` <br/>`` d<BR/>e', '|'), 'a|b `<br>` c\\<br> ``x ` <br/>`` d|e');
  assert.equal(outsideCode('a `b` a ` a\n\na ` a', (part) => part.replaceAll('a', 'x')), 'x `b` x ` x\n\nx ` x');
});

test('copied text has the break, and inline code as it is (#182)', () => {
  assert.equal(plainForClipboard('یک<br>دو `<br>` و `a\\*b` \\*سه\\*'), 'یک\nدو `<br>` و `a\\*b` *سه*');
  assert.equal(plainForClipboard('یک\n\n<br />\n\nدو\\\nسه'), 'یک\n\n\nدو\nسه');
});

test('a tag is no word (#182)', () => {
  assert.equal(countWords('| یک<br>دو<br/>سه |').words, 3);
});

test('the outline has no tags (#182)', () => {
  assert.deepEqual(sourceHeadings('# یک<br>دو').map((heading) => heading.text), ['یک\nدو']);
});
