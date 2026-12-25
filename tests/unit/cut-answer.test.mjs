import '../helpers/ts.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { wholeWords, askForMore, withMore } = await import('../../renderer/src/cut-answer.ts');

test('the last word of a cut answer is asked for again', () => {
  assert.equal(wholeWords('one two thr'), 'one two ');
  assert.equal(wholeWords('یک\n\nدو سه'), 'یک\n\nدو ');
  assert.equal(wholeWords('یک\n\nدو'), 'یک\n\n');
  assert.equal(wholeWords('one'), 'one');
  assert.equal(wholeWords(''), '');
});

test('the rest joins at the seam', () => {
  assert.equal(withMore('one two ', 'three four'), 'one two three four');
  assert.equal(withMore('one\n\n', 'two'), 'one\n\ntwo');
  assert.equal(withMore('این یک جملهٔ بلند است ', 'یک جملهٔ بلند است که ادامه دارد'), 'این یک جملهٔ بلند است که ادامه دارد');
  assert.equal(withMore('and so on ', 'on and on'), 'and so on on and on');
});

test('the question for the rest keeps the conversation', () => {
  const asked = [{ role: 'user', text: 'q' }];
  const more = askForMore(asked, 'one two ');
  assert.deepEqual(more.slice(0, 2), [{ role: 'user', text: 'q' }, { role: 'model', text: 'one two' }]);
  assert.equal(more[2].role, 'user');
  assert.equal(asked.length, 1);
});
