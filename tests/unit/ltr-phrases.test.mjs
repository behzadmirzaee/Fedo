// Which parts of a Persian line keep their left-to-right order, as a browser then draws them (#249, #255).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../helpers/ts.mjs';

const { ltrRanges, ltrRangesInSource } = await import('../../renderer/src/ltr-phrases.ts');
const { bidiLine } = await import('../../renderer/src/bidi-phrases.ts');
const { dirOfCode } = await import('../../renderer/src/text-direction.ts');
const { phoneNumbersIn } = await import('../../renderer/src/long-numbers.ts');

const BEFORE = 'این قطعه ', AFTER = ' را شنید';
const MIRROR = { '(': ')', ')': '(', '[': ']', ']': '[', '{': '}', '}': '{' };

/** the line from left to right as it is drawn: runs of a level are turned around, from the highest one down */
function drawn(text, ltr) {
  const { levels } = bidiLine(text, ltr.map((range) => ({ range, dir: 'ltr' })), 'rtl');
  let chars = [...text].map((char, i) => ({ level: levels[i], char: levels[i] % 2 ? MIRROR[char] ?? char : char }));
  for (let level = Math.max(...levels); level > 0; level--) {
    const out = [];
    for (let at = 0; at < chars.length;) {
      let end = at;
      while (end < chars.length && chars[end].level >= level) end++;
      out.push(...(end > at ? chars.slice(at, end).reverse() : [chars[end++]]));
      at = end;
    }
    chars = out;
  }
  return chars.map(({ char }) => char).join('');
}
const reversed = (text) => [...text].reverse().join('');

/** `[words](link)` in the text stands for a link on these words */
function readLinks(marked) {
  const links = [];
  let text = '', at = 0;
  for (const m of marked.matchAll(/\[([^\]]*)\]\(link\)/g)) {
    text += marked.slice(at, m.index);
    links.push([text.length, text.length + m[1].length]);
    text += m[1];
    at = m.index + m[0].length;
  }
  return { text: text + marked.slice(at), links };
}
function drawnInPersian(marked) {
  const { text, links } = readLinks(BEFORE + marked + AFTER);
  return drawn(text, ltrRanges(text, { links }));
}
const staysWhole = (marked, shown = readLinks(marked).text) =>
  assert.equal(drawnInPersian(marked), reversed(AFTER) + shown + reversed(BEFORE), marked);

test('English in brackets or quotes keeps the number after a sign (#255)', () => {
  for (const phrase of ['(Pitchfork, 2019)', '[Pitchfork, 2019]', '"Pitchfork, 2019"', "'Pitchfork, 2019'",
    '(Pitchfork, 2019; NME, 2020)', '(n = 120)', '(width: 100%)', '(Billboard: #1)', '(Pitchfork - 2019)', '(Smith et al., 2019)',
    '(Pitchfork, 2019–2020)', '(USD: $5)', '{a: 1}', 'Coldplay (NME, 1996)',
    '(Pitchfork 2019)', '(Pitchfork, May 2019)', 'Coldplay (London, 1996)', 'f(x, 2)']) staysWhole(phrase);
  // these quotes have no mirror image: the line draws them by the order of the text, around English too
  staysWhole('“Pitchfork, 2019”', '”Pitchfork, 2019“');
});

test('an English link is never cut in two (#255)', () => {
  for (const phrase of ['([Pitchfork, 2019](link))', 'Coldplay ([NME, 1996](link))', '[Pitchfork, 2019](link)', '[React - 19](link)',
    '[Chapter: 3](link)', '[2019 Pitchfork](link)', '[1. Intro](link)']) staysWhole(phrase);
});

test('a number after English without brackets belongs to the Persian sentence, and so does its full stop', () => {
  assert.equal(drawn('نسخه React: 19', ltrRanges('نسخه React: 19')), '19 :React ' + reversed('نسخه'));
  const people = 'از React - 5 نفر';
  assert.equal(drawn(people, ltrRanges(people)), reversed('نفر') + ' 5 - React ' + reversed('از'));
  assert.equal(drawn('از React.', ltrRanges('از React.')), '.React ' + reversed('از'));
});

test('the source view keeps brackets whole too, with and without a link (#255)', () => {
  for (const phrase of ['(Pitchfork, 2019)', '(**Pitchfork**, 2019)', '([Pitchfork, 2019](https://a.com))']) {
    const line = BEFORE + phrase + AFTER;
    assert.equal(drawn(line, ltrRangesInSource(line)), reversed(AFTER) + phrase + reversed(BEFORE), phrase);
  }
});

test('code that is a phone or card number reads from the left (#249)', () => {
  for (const code of ['۰۹۱۲ ۳۴۵ ۶۷۸۹', '+۹۸ ۹۱۲ ۳۴۵ ۶۷۸۹', '(۰۲۱) ۸۸۷۷ ۶۶۵۵', '۶۰۳۷ ۹۹۷۱ ۱۲۳۴ ۵۶۷۸']) assert.equal(dirOfCode(code), 'ltr', code);
  for (const code of ['۱۸ تا ۳۰', '۱۸ - ۳۰', '۱۴۰۴/۱۰/۰۹', '۱۴۰۴-۱۰-۰۹', '۰۹-۱۰-۱۴۰۴', 'تلفن: ۰۹۱۲ ۳۴۵ ۶۷۸۹']) assert.equal(dirOfCode(code), 'rtl', code);
});

test('a phone number among Persian words of a code keeps its order; a date is left alone (#249)', () => {
  const code = 'تلفن: ۰۹۱۲ ۳۴۵ ۶۷۸۹';
  assert.deepEqual(phoneNumbersIn(code), [[6, code.length]]);
  assert.equal(drawn(code, phoneNumbersIn(code)), '۰۹۱۲ ۳۴۵ ۶۷۸۹ :' + reversed('تلفن'));
  assert.deepEqual(phoneNumbersIn('تاریخ: ۱۴۰۴-۱۰-۰۹ و ۰۹-۱۰-۱۴۰۴'), []);
  const line = 'شماره `۰۹۱۲ ۳۴۵ ۶۷۸۹` در صفحه';
  assert.equal(drawn(line, ltrRangesInSource(line)), reversed(' در صفحه') + '`۰۹۱۲ ۳۴۵ ۶۷۸۹`' + reversed('شماره '));
});
