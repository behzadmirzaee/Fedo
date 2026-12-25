// The ready-made fixes of the find bar (#151).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../helpers/ts.mjs';

const { LATIN_NUMBER, SPACE_BEFORE_SIGN, changeInWords, persianNumber } = await import('../../renderer/src/text-fixes.ts');
const digits = (text) => text.replace(LATIN_NUMBER, persianNumber);
const spaces = (text) => text.replace(SPACE_BEFORE_SIGN, '');

test('numbers and times become Persian (#151)', () => {
  for (const [before, after] of [
    ['12.5 متر', '۱۲٫۵ متر'], ['ساعت 12:30', 'ساعت ۱۲:۳۰'], ['ساعت 12:30:45.', 'ساعت ۱۲:۳۰:۴۵.'], ['نسبت 16:9 خوب', 'نسبت ۱۶:۹ خوب'], ['سال 2020: خوب', 'سال ۲۰۲۰: خوب'],
    ['1,234,567 تومان', '۱,۲۳۴,۵۶۷ تومان'], ['1,234.5', '۱,۲۳۴٫۵'], ['عدد 5.', 'عدد ۵.'], ['(20)', '(۲۰)'], ['5، 6', '۵، ۶'], ['20%', '۲۰%'],
  ]) assert.equal(digits(before), after, before);
});
test('versions, dates, addresses and names stay (#151)', () => {
  for (const text of ['نسخه 3.5.0', '2026.12.25', '192.168.1.1', '192.168.1.1:80', 'G1', 'a1', '1a', 'v2.0', '2026/12/25', '2026-12-25', '10-20', 'a@1.com', 'http://1.2.3.4:8080', '#12', 'x_1', 'localhost:3000'])
    assert.equal(digits(text), text, text);
});
test('a space goes only before real punctuation (#151)', () => {
  for (const [before, after] of [
    ['خوب است .', 'خوب است.'], ['خوب است . بعد', 'خوب است. بعد'], ['سلام ، خوبی ؟', 'سلام، خوبی؟'], ['وای !', 'وای!'], ['مثال : این', 'مثال: این'], ['و ...', 'و...'], ['«خوب است .»', '«خوب است.»'], ['(خوب .)', '(خوب.)'],
  ]) assert.equal(spaces(before), after, before);
  for (const text of ['فایل .env', 'پسوند .md است', 'خنده :smile: خوب', 'عدد .5']) assert.equal(spaces(text), text, text);
});
test('samples show the words around a change', () => {
  assert.deepEqual(changeInWords('این خوب است . بعد', 11, 12, ''), { from: 'است .', to: 'است.' });
  assert.deepEqual(changeInWords('ساعت 12:30', 5, 10, '۱۲:۳۰'), { from: '12:30', to: '۱۲:۳۰' });
});
