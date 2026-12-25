import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../helpers/ts.mjs';

const { headingFor } = await import('../../renderer/src/heading-anchor.ts');
const HEADINGS = ['Plain title', 'عنوان ساده', 'نصب و راه‌اندازی', '1. Intro', 'What’s new?', 'مقدمه (کوتاه)', 'Same', 'Same', 'C++ & C#', 'snake_case', 'Same 1'];

test('names as GitHub makes them (#152)', () => {
  for (const [anchor, text] of [['plain-title', 'Plain title'], ['عنوان-ساده', 'عنوان ساده'], ['نصب-و-راه‌اندازی', 'نصب و راه‌اندازی'], ['نصب-و-راهاندازی', 'نصب و راه‌اندازی'], ['1-intro', '1. Intro'],
    ['whats-new', 'What’s new?'], ['مقدمه-کوتاه', 'مقدمه (کوتاه)'], ['c--c', 'C++ & C#'], ['snake_case', 'snake_case'], ['Plain-Title', 'Plain title']]) assert.equal(HEADINGS[headingFor(HEADINGS, anchor)], text, anchor);
  assert.equal(headingFor(HEADINGS, 'same'), 6);
  assert.equal(headingFor(HEADINGS, 'same-1'), 7);
  assert.equal(headingFor(HEADINGS, 'same-1-1'), 10);
});
test('the names links used until now work too (#152)', () => {
  assert.equal(headingFor(HEADINGS, '1.-intro'), 3);
  assert.equal(headingFor(HEADINGS, 'مقدمه-(کوتاه)'), 5);
  assert.equal(headingFor(HEADINGS, 'nothing'), -1);
  assert.equal(headingFor(HEADINGS, ''), -1);
});
