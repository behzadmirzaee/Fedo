import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../helpers/ts.mjs';

const { splitFrontMatter, joinFrontMatter, frontMatterEntries, editFrontMatterEntry, addFrontMatterEntry, removeFrontMatterEntry } = await import('../../renderer/src/front-matter.ts');

const block = (...lines) => `---\n${lines.map((line) => `${line}\n`).join('')}---\n\n`;
const BODY = 'متن\n';

const KEPT = {
  'plain keys': block('title: x', 'tags: [a]'),
  'a Persian key': block('عنوان: متن'),
  'a quoted key (#144)': block('"title": x'),
  'a key with a colon (#144)': block('title: x', 'og:title: y'),
  'a key with a slash (#144)': block('a/b: y'),
  'a key with $ (#144)': block('$schema: x'),
  'a comment first (#144)': block('# note', 'title: x'),
  'a comment later': block('title: x', '# note'),
  'nothing in it (#144)': '---\n---\n\n',
  'nested values': block('a: |', '  one', '  two', 'b:', '- x', '- y'),
  'Windows line ends': '---\r\ntitle: x\r\n---\r\n\r\n',
};
for (const [what, frontMatter] of Object.entries(KEPT)) {
  test(`front matter: ${what}`, () => {
    const split = splitFrontMatter(frontMatter + BODY);
    assert.deepEqual(split, { frontMatter, body: BODY });
    assert.equal(joinFrontMatter(split.frontMatter, split.body), frontMatter + BODY);
  });
}

const NOT_FRONT_MATTER = {
  'a rule and a sentence': '---\nسلام این متن است\n---\n',
  'a rule and a heading': '---\n# عنوان\n---\n',
  'a rule and a list': '---\n- a\n- b\n---\n',
  'a rule and an address': '---\nhttps://a.com: سایت خوب\n---\n',
  'a rule and a time': '---\n12:30 جلسه\n---\n',
  'a rule and bold text': '---\n**a**: b\n---\n',
  'no closing line': '---\ntitle: x\n\nمتن\n',
};
for (const [what, text] of Object.entries(NOT_FRONT_MATTER)) {
  test(`not front matter: ${what}`, () => { assert.equal(splitFrontMatter(text).frontMatter, ''); });
}

test('keys Fedo does not edit are shown, and only shown', () => {
  const text = block('title: x', '"my key": y', 'og:title: z');
  assert.deepEqual(frontMatterEntries(text), [
    { key: 'title', value: 'x', editable: true }, { key: 'my key', value: 'y', editable: false }, { key: 'og:title', value: 'z', editable: false },
  ]);
  assert.equal(editFrontMatterEntry(text, 2, { value: 'new' }), text);
});

test('changing, adding and removing a property leaves the others as they are', () => {
  const text = block('# note', 'title: x', 'og:title: z');
  assert.equal(editFrontMatterEntry(text, 0, { value: 'y' }), block('# note', 'title: y', 'og:title: z'));
  assert.equal(removeFrontMatterEntry(text, 0), block('# note', 'og:title: z'));
  assert.equal(addFrontMatterEntry(text, 'new'), block('# note', 'title: x', 'og:title: z', 'new:'));
  assert.equal(removeFrontMatterEntry(block('title: x'), 0), '');
});
