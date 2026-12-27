import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../helpers/ts.mjs';

const { cleanName, nameFromText } = await import('../../renderer/src/name-from-text.ts');

const names = (cases) => { for (const [md, name] of cases) assert.equal(nameFromText(md), name, JSON.stringify(md)); };

test('the first readable line names the document, whatever comes later (#219)', () => {
  names([
    ['# گزارش ماهانه\n\nمتن', 'گزارش ماهانه'],
    ['یادداشت امروز درباره‌ی خرید\n\nمتن\n\n## منابع', 'یادداشت امروز درباره‌ی خرید'],
    ['سلام دوستان\n\n```bash\n# install deps\n```', 'سلام دوستان'],
    ['\r\n  first words\r\nmore', 'first words'],
    ['## عنوان ##', 'عنوان'],
    ['# 1. Intro', '1. Intro'],
    ['# آب H<sup>2</sup>O و <kbd>Ctrl</kbd>', 'آب H2O و Ctrl'],
  ]);
});
test('what is not text is passed over (#219)', () => {
  names([
    ['```bash\n# install deps\n```\n\nمتن', 'متن'],
    ['````\n```\ncode\n````\n\nمتن', 'متن'],
    ['$$\nx^2\n$$\n\nمتن', 'متن'],
    ['$$x^2$$\n\nمتن', 'متن'],
    ['<!-- a\nb -->\n\nمتن', 'متن'],
    ['![](a%20b.png)\n\nمتن', 'متن'],
    ['| نام | سن |\n| - | - |\n| a | 1 |\n\nمتن', 'متن'],
    ['***\n\nمتن', 'متن'],
    ['<br />\n\nمتن', 'متن'],
    ['[1]: https://a.com\n\nمتن', 'متن'],
    ['> [!NOTE]\n> متن', 'متن'],
    ['#\n\n???\n\nمتن', 'متن'],
  ]);
});
test('the signs of Markdown are not part of the name (#219)', () => {
  names([
    ['- خرید نان', 'خرید نان'],
    ['* [ ] خرید نان', 'خرید نان'],
    ['> 1. نقل قول', 'نقل قول'],
    ['**مهم:** جلسه‌ی فردا', 'مهم جلسه‌ی فردا'],
    ['# ***گزارش*** `v2`', 'گزارش v2'],
    ['[گزارش](https://a.com/x) را ببینید', 'گزارش را ببینید'],
    ['[[page|نام صفحه]] و [[other]]', 'نام صفحه و other'],
    ['snake_case_name و _کج_', 'snake_case_name و کج'],
    ['1\\. مورد \\*اول\\*', '1. مورد اول'],
    ['one<br>two&#x20;', 'one two'],
    ['H~2~O و ~۵ نفر', 'H2O و ~۵ نفر'],
    ['C# notes', 'C# notes'],
  ]);
});
test('the title property comes first, when it has something in it (#219)', () => {
  names([
    ['---\ntags: [a]\ntitle: "گزارش: پاییز"\n---\n\n# تیتر', 'گزارش پاییز'],
    ['---\ntitle:\n---\n\nمتن سند', 'متن سند'],
    ['---\ntags: [a]\n---\n\nمتن سند', 'متن سند'],
    ['---\n\nمتن سند', 'متن سند'],
  ]);
});
test('a long line ends at a word, and a name never ends in a loose sign (#219)', () => {
  const long = 'این یک جمله‌ی خیلی بلند است که برای نام فایل مناسب نیست چون از شصت نویسه هم بیشتر می‌شود';
  const name = nameFromText(long);
  assert.ok(name.length <= 60 && long.startsWith(`${name} `), name);
  assert.equal(nameFromText('سلام دنیا.'), 'سلام دنیا');
  assert.equal(nameFromText('خرید،'), 'خرید');
  assert.equal(nameFromText('a'.repeat(59) + '😀😀'), 'a'.repeat(59));
});
test('no name comes from an empty document or a name Windows keeps for itself (#219)', () => {
  names([['', null], ['\n\n', null], ['---', null], ['```\nopen', null], ['# CON', null], ['nul.txt\n\nمتن', 'متن'], ['# Console', 'Console']]);
});
test('a typed name loses what a file name cannot have', () => {
  assert.equal(cleanName(' a/b:  c?. '), 'a b c');
});
