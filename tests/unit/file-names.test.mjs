import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../helpers/ts.mjs';

const { STAMP_RE, cleanName, othersWith, samePath, suggestedName, timeStamp } = await import('../../renderer/src/file-names.ts');

test('the same file is recognised with either slash and in any case', () => {
  assert.equal(samePath('C:\\Docs\\Note.md', 'c:/docs/note.md'), true);
  assert.equal(samePath('/docs/note.md', '/docs/other.md'), false);
});
test('a document without a file is never the same as another', () => {
  for (const [a, b] of [[null, null], [null, '/a.md'], ['', ''], [undefined, '/a.md']]) assert.equal(samePath(a, b), false);
});
test('the suggested name comes from the file, the tab name, the first heading, then the first line', () => {
  const doc = { path: null, title: null, md: 'opening line\n\n# گزارش: ماهانه' };
  assert.equal(suggestedName({ ...doc, path: '/docs/a.md', title: 'x' }), '/docs/a.md');
  assert.equal(suggestedName({ ...doc, title: 'plan?' }), 'plan.md');
  assert.equal(suggestedName(doc), 'گزارش ماهانه.md');
  assert.equal(suggestedName({ ...doc, md: '\n  first words\nmore' }), 'first words.md');
});
test('a typed name loses what a file name cannot have', () => {
  assert.equal(cleanName(' a/b:  c?. '), 'a b c');
});
test('the time stamp is one the save window recognises in a name', () => {
  assert.match(`note-${timeStamp(new Date(2026, 0, 2, 3, 4))}`, STAMP_RE);
});
test('the other tabs with a file leave out the tab itself', () => {
  const [a, b, c] = [{ path: '/x.md' }, { path: '/X.md' }, { path: null }];
  assert.deepEqual(othersWith([a, b, c], '/x.md', a), [b]);
});
