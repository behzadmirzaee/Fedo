// The ready-made fixes of the find bar (#151).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../helpers/ts.mjs';

const {
  LATIN_NUMBER, SPACE_BEFORE_SIGN, REPEATED_WORD, SIGN, THREE_DOTS, UNSEEN_MARK, HIDDEN_PART,
  changeInWords, curlyQuotes, hasMoreThanUnseen, isEllipsis, isStraySpace, missesSpace, onlyOnce, persianNumber, withoutUnseen,
} = await import('../../renderer/src/text-fixes.ts');
const digits = (text) => text.replace(LATIN_NUMBER, persianNumber);
const spaces = (text) => text.replace(SPACE_BEFORE_SIGN, (match, at) => (isStraySpace(text, at, at + match.length) ? '' : match));
const spaced = (text) => text.replace(SIGN, (sign, at) => (missesSpace(text, at) ? `${sign} ` : sign));
const dots = (text) => text.replace(THREE_DOTS, (match, at) => (isEllipsis(text, at) ? '…' : match));
const once = (text) => text.replace(REPEATED_WORD, (match, first, others) => onlyOnce(first, others) ?? match);
const check = (fix, pairs, same) => {
  for (const [before, after] of pairs) assert.equal(fix(before), after, before);
  for (const text of same) assert.equal(fix(text), text, text);
};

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
test('a space before punctuation in English text', () => {
  check(spaces, [
    ['on Monday , and', 'on Monday, and'], ['really ?', 'really?'], ['wow ! nice', 'wow! nice'], ['what ?! no', 'what?! no'], ['first ; second', 'first; second'], ['note : this', 'note: this'], ['"done ."', '"done."'], ['done .', 'done.'],
  ], ['the .env file', 'say :smile: now', 'fine :)', 'fine ;)', 'fine :-(', 'fine :D', 'red !important', 'a != b', 'the ?id=1 part', 'costs .5 more', 'a, b, ...', 'No ... yet', 'a ratio of 4 : 3', 'x := y', 'tags !!int here', 'no space, here.', '![x] and ![y]']);
});
test('a missing space after punctuation', () => {
  check(spaced, [
    ['the page,the bar', 'the page, the bar'], ['yes;no', 'yes; no'], ['What?Yes!No', 'What? Yes! No'], ['می‌شوند،چون', 'می‌شوند، چون'], ['چرا؟چون', 'چرا؟ چون'], ['“Ready”,she said', '“Ready”, she said'], ['(see it),then', '(see it), then'], ['one,two,three.', 'one, two, three.'],
  ], ['1,000', '۱،۲', 'x,y', 'f(x,y)', '(a,b,c)', 'https://a.com/x,y?b=c', 'me@a.com,you', 'a,b.csv', 'report,final.pdf', 'a?b=c', '&nbsp;text', 'red !important', 'end,', 'a, b', '#one,two', 'TL;DR', 'win,src: fix', `page,${HIDDEN_PART}`]);
});
test('three dots', () => {
  check(dots, [['wait...', 'wait…'], ['صبر کن...', 'صبر کن…'], ['one... two...', 'one… two…'], ['[...]', '[…]'], ['wait...what', 'wait…what'], ['and so on ...', 'and so on …']],
    ['wait....', 'a . . . b', '1...10', 'f(a, ...rest)', `(...${HIDDEN_PART})`, '../../a', '.../src', 'a..b', 'done.']);
});
test('invisible marks go, half-spaces and emoji stay', () => {
  const clean = (text) => text.replace(UNSEEN_MARK, (mark, at) => withoutUnseen(mark, at) ?? mark);
  check(clean, [['of\u200Bten', 'often'], ['\uFEFFstart', 'start'], ['co\u00ADop', 'coop'], ['10\u00A0km', '10 km'], ['5\u202Fpm', '5 pm']],
    ['می\u200Cشود', '👨\u200D👩\u200D👧', '❤\uFE0F', '\u200Fسلام\u200E', '\u2067x\u2069', 'a\u00A0\u00A0\u00A0b', '\u00A0indented']);
  assert.equal(hasMoreThanUnseen('\u00A0'), false);
  assert.equal(hasMoreThanUnseen('\u200B \u00A0'), false);
  assert.equal(hasMoreThanUnseen('a\u00A0'), true);
});
test('curly quotes turn toward the words', () => {
  check(curlyQuotes, [
    ['"Ready"', '“Ready”'], ['He said "yes", then "no".', 'He said “yes”, then “no”.'], ["Don't", 'Don’t'], ["the dogs' bowl", 'the dogs’ bowl'], ["it's 'fine' now", 'it’s ‘fine’ now'],
    ['("so")', '(“so”)'], ['"in 2026"', '“in 2026”'], ["'Tis the '90s", '’Tis the ’90s'], [`"She said 'hi' to me"`, '“She said ‘hi’ to me”'], [`"'Tis so"`, '“’Tis so”'], ["the 1960's", 'the 1960’s'],
    [`"${HIDDEN_PART}" is code`, `“${HIDDEN_PART}” is code`], [`${HIDDEN_PART}'s name`, `${HIDDEN_PART}’s name`], ['“already" done', '“already” done'], ['the "24" one', 'the “24” one'], ['"base-", "out-".', '“base-”, “out-”.'], ['and/or-"so"', 'and/or-“so”'],
  ], [`5'10"`, `He is 5'10" tall`, `a 24" screen`, "6' tall", '“done”', 'plain']);
});
test('a repeated little word goes once', () => {
  check(once, [['after the the review', 'after the review'], ['The the end', 'The end'], ['to  to go', 'to go'], ['of of of it', 'of it'], ['and and', 'and']],
    ['very very good', 'he had had it', 'that that', 'told you you could', 'A a B b', 'bathe the cat', 'the theme', 'the then', 'or of', 'the-the', "a a's", 'the. The']);
});
