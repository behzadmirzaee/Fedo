// What is on the page has to be the same page after saving and opening again.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { Fedo, SETTLE, wait } from '../helpers/app.mjs';

let fedo;
before(async () => { fedo = await Fedo.start({ files: { 'anchor.md': 'anchor\n' } }); });
after(() => fedo.quit());

let n = 0;
/** opens the text, then three times: change a letter, save, open again. Gives the page each time. */
async function threeRounds(content) {
  const name = `round-${++n}.md`;
  fedo.write(name, `first\n\n${content}`);
  await fedo.open(name);
  const pages = [await fedo.text()];
  for (let i = 0; i < 3; i++) {
    await fedo.caretInFirst();
    await fedo.type('.');
    await wait(SETTLE);
    await fedo.save();
    await fedo.reopen(name);
    pages.push((await fedo.text()).replace('.'.repeat(i + 1), ''));
  }
  return pages;
}

const STAYS = {
  'text before a link or bold (#142)': [
    '\\[1]: https://a.com/x', '\\[منبع]: https://a.com/y', '\\[2]: www.a.com', '* \\[3]: https://a.com/z\n* \\[4]: https://b.com/y', '> \\[5]: https://a.com/q',
    '1\\. **bold** text', '\\- **bold** text', '\\> **bold** text', '\\# **bold** text', 'use \\<title> and **bold**', 'a \\` b **c** \\` d',
  ],
  'sources nothing refers to (#143)': ['text', '[1]: https://a.com/x\n[2]: <https://b.com/y> "title"', '## منابع', '[منبع]: https://a.com/x', '[//]: # (یادداشت)', '* یک\n\n  [3]: https://c.com'],
  'the same label in the text and in a source (#143)': ['طبق \\[1] **مهم** است و \\[1]', '[1]: https://a.com/x'],
  'a footnote': ['متن[^1]', '[^1]: پانویس'],
};
for (const [what, blocks] of Object.entries(STAYS)) {
  test(`stays the same page: ${what}`, async () => {
    const [opened, ...later] = await threeRounds(`${blocks.join('\n\n')}\n`);
    assert.deepEqual(later, [opened, opened, opened]);
  });
}

const SAME_FILE = {
  'sources nothing refers to (#143)': 'متن\n\n[1]: https://a.com/x\n[2]: https://b.com/y\n',
  'a source with a title (#143)': 'متن\n\n[1]: https://a.com/x "عنوان"\n',
  'a hidden comment (#143)': 'متن\n\n[//]: # (یادداشت خصوصی)\n',
  'GitHub alerts (#147)': '> [!NOTE]\n> متن\n',
  'Obsidian callouts (#147)': '> [!info] عنوان\n> متن\n',
  'wiki links (#147)': 'به [[صفحه]] و [[my_page#تیتر|نام]] برو\n',
  'wiki pictures (#147)': '![[عکس.png]]\n',
  'marked text (#147)': '==مهم== است و ==این== هم\n',
  'tags (#147)': '#برچسب متن\n',
  'headings, lists and tasks': '# یک\n\n## دو\n\n* الف\n* ب\n  * پ\n\n1. یک\n2. دو\n\n* [ ] کار\n* [x] شد\n',
  'a table': '| الف | ب |\n| --- | - |\n| ۱   | ۲ |\n',
  'code, formulas and diagrams': '```js\nconst a = 1;\n```\n\n```mermaid\ngraph TD\nA-->B\n```\n\n$$\n\\frac{a}{b}\n$$\n\nاین $x^2$ است\n',
  'what stands after the language of a code block (#147)': '```js title="a.js"\nconst a = 1;\n```\n\n```js {1,3}\nconst a = 1;\n```\n\n```mermaid theme=dark\ngraph TD\nA-->B\n```\n\n$$\nx^2\n$$\n\n```\nplain\n```\n',
  'bold, italic, struck and coloured text': '**ضخیم** و *کج* و ~~خط~~ و `کد` و <span style="color:#D93A3A">رنگ</span>\n',
  'bold written with underscores': '__ضخیم__ و _کج_\n',
  'links and pictures': '[متن](https://a.com) و <https://a.com/x>\n\n![زیرنویس](a.png)\n',
  'front matter': '---\ntitle: x\ntags: [a]\n---\n\nمتن\n',
  'front matter with keys Fedo does not edit (#144)': '---\n# note\n"title": x\nog:title: y\n$schema: z\n---\n\nمتن\n',
  'empty front matter (#144)': '---\n---\n\nمتن\n',
  'raw HTML': '<details>\n<summary>عنوان</summary>\n\nمتن\n\n</details>\n',
  'line breaks written as a tag (#182)': 'یک<br>دو<br/>سه<br />چهار<BR>\n\n## یک<br>دو\n\n### یک<br/>دو<br>\n\n* یک<br>دو\n\n> یک<br>\n\n**یک<br>دو** و [یک<br>دو](https://a.com)\n\n\\<br> و `<br>`\n',
  'line breaks in a table (#182)': '| یک<br>دو | ب          |\n| -------- | ---------- |\n| a<br/>b  | **a<BR>b** |\n| <br>     | x<br>      |\n| `<br>`   | \\<br>      |\n',
  'an empty line and a break with «\\»': 'یک\n\n<br />\n\nدو\\\nسه\n',
  'prices': 'از $5 تا $10 است\n',
  'subscripts (#147)': '# H~2~O\n\nفرمول C~6~H~12~O~6~ و **H~2~O** و [H~2~O](https://a.com) و ~~H~2~O~~ و x ~(i)~\n\n| H~2~O | ~~x~~ |\n| ----- | ----- |\n| x~1~  | ~5 MB |\n',
  'subscripts written as HTML (#147)': 'H<sub>2</sub>O و **H<sub>2</sub>O** و ~~H<sub>2</sub>~~ و <sub>دو کلمه</sub>\n\n<sub>**a**</sub> و <sub></sub> و <sub class="x">b</sub>\n',
  'simple HTML tags (#183)': '## کلید <kbd>Ctrl</kbd>\n\n<kbd>Ctrl</kbd> + <kbd>S</kbd> و <kbd>A</kbd><kbd>B</kbd> و x<sup>2</sup> و <mark>دو کلمه</mark>، <u>خط</u> و <b>ضخیم</b> و <i>کج</i>\n\n* <kbd>\\*</kbd> و **<kbd>Esc</kbd>** و [<b>x</b>](https://a.com)\n\n> <mark>نقل</mark>\n\n<mark>یک\\\nدو</mark>\n\n<kbd>A</kbd>\\\n<kbd>B</kbd>\n\n| <kbd>F1</kbd> | ب                   |\n| ------------- | ------------------- |\n| x<sup>2</sup> | <mark>a<br>b</mark> |\n',
  'HTML tags that are not simple stay HTML (#183)': '<kbd class="x">a</kbd> و <b>باز و <b><i>تو در تو</i></b> و <kbd></kbd> و `<kbd>a</kbd>` و \\<b>a\n',
  '«about» and home folders (#173)': '~5 MB\n\nاز ~۵ تا ~۱۰ و **~5** یا [~6](https://a.com)\n\n~/a and ~/b, ~100,~200\n\nH~2~O is ~5 g and x~(i+1)~ y\n\n~5 g of H~2~O و ~۵ تا ~۱۰ لیتر H~2~O و ~~خط H~2~O~~\n',
  'text struck with one «~» (#173)': '~a b~ c و a~b c~d و ~~x~~\n',
  'a «~» that is not a mark (#173)': '\\~a\\~ و H\\~2\\~O\n\n\\~\\~\\~ x\n',
};
for (const [what, content] of Object.entries(SAME_FILE)) {
  test(`opening and saving keeps the file: ${what}`, async () => {
    const name = `same-${++n}.md`;
    assert.equal(await fedo.resave(name, content), content);
  });
}

test('every key of the front matter is in the properties box (#144)', async () => {
  fedo.write('properties.md', '---\ntitle: x\nog:title: y\n---\n\nمتن\n');
  await fedo.open('properties.md');
  const rows = await fedo.page.evaluate(() => [...document.querySelectorAll('.pane.active .fm-box tr')].map((row) => [row.cells[0].textContent, row.cells[1].textContent, row.classList.contains('fm-readonly')]));
  assert.deepEqual(rows, [['title', 'x', false], ['og:title', 'y', true]]);
  assert.equal(await fedo.text(), 'متن');
});

test('a reference link still becomes a link, and its definition goes into it', async () => {
  const saved = await fedo.resave('reference.md', 'see [this][1] and [2]\n\n[1]: https://a.com\n[2]: https://b.com\n[3]: https://c.com\n');
  assert.equal(await fedo.count('a'), 3);
  assert.equal(saved, 'see [this](https://a.com) and [2](https://b.com)\n\n[3]: https://c.com\n');
});

test('opening a file with sources does not mark it as changed', async () => {
  fedo.write('clean.md', 'متن\n\n[1]: https://a.com/x\n');
  await fedo.open('clean.md');
  assert.equal((await fedo.tabs()).find((tab) => tab.name === 'clean.md')?.dirty, false);
});

test('a source typed with a pasted address, and a pasted list, stay (#142, #143)', async () => {
  fedo.write('paste.md', 'first\n');
  await fedo.open('paste.md');
  await fedo.caretInFirst();
  await fedo.key('Enter');
  await fedo.type('[1]: ');
  await fedo.app.evaluate(({ clipboard }) => { clipboard.writeText('https://a.com/x'); });
  await fedo.key('Control+v');
  await fedo.key('Enter');
  await fedo.app.evaluate(({ clipboard }) => { clipboard.writeText('[2]: https://b.com/y\n[3]: https://c.com/z'); });
  await fedo.key('Control+v');
  await wait(SETTLE);
  const typed = (await fedo.text()).trim();
  assert.match(typed, /\[1\]: https:\/\/a\.com\/x\n\[2\]: https:\/\/b\.com\/y\n\[3\]: https:\/\/c\.com\/z/);
  for (let i = 0; i < 2; i++) { await fedo.save(); await fedo.reopen('paste.md'); }
  assert.equal((await fedo.text()).trim(), typed);
});

/** [bold part] in the text typed with Ctrl+B or Ctrl+I */
const MARKED = ['[عنوان:]متن', 'گفت [«سلام»]و رفت', '[سوال؟]جواب', '[نتیجه.]بعد', '[(الف)]متن', '[۵۰٪]تخفیف', '[Note:]text', '[عنوان:] متن', '[عنوان]:متن', 'می[خوا]هم', '[متن!]', 'این [...] است', 'الف[!]ب'];
for (const [shortcut, tag] of [['Control+b', 'strong'], ['Control+i', 'em']]) {
  test(`${tag} text next to a letter keeps its format (#145)`, async () => {
    const name = `marks-${tag}.md`;
    fedo.write(name, 'first\n');
    await fedo.open(name);
    await fedo.caretInFirst();
    for (const line of MARKED) {
      await fedo.key('Enter');
      const [start, marked, end] = line.split(/[[\]]/);
      if (start) await fedo.insert(start);
      await fedo.key(shortcut);
      await fedo.insert(marked);
      await fedo.key(shortcut);
      if (end) await fedo.insert(end);
    }
    await wait(SETTLE);
    const typed = await fedo.text();
    await fedo.save();
    await fedo.reopen(name);
    assert.equal(await fedo.text(), typed);
    assert.equal(await fedo.count(tag), MARKED.length);
  });
}

test('an address typed in the text is the same address after opening again', async () => {
  const typed = ['https://a.com/?utm_source=x&utm_medium=y_z', 'https://a.com/~user/a*b', 'https://fa.wikipedia.org/wiki/A_(b)', 'www.a.com/a_b'];
  fedo.write('addresses.md', 'first\n');
  await fedo.open('addresses.md');
  await fedo.caretInFirst();
  for (const address of typed) { await fedo.key('Enter'); await fedo.insert(address); }
  await fedo.key('Enter');
  await fedo.key('Control+b');
  await fedo.insert('https://a.com/a_b');
  await wait(SETTLE);
  await fedo.save();
  await fedo.reopen('addresses.md');
  const links = await fedo.page.evaluate(() => [...document.querySelectorAll('.pane.active .ProseMirror a')].map((a) => a.getAttribute('href')));
  assert.deepEqual(links, [...typed.slice(0, 3), 'http://www.a.com/a_b', 'https://a.com/a_b']);
});

test('prices in the text stay prices', async () => {
  const lines = ['5 تا 10$', '5$ یا $5', '$100 (صد $)', '10$ و 20$'];
  fedo.write('prices.md', 'first\n');
  await fedo.open('prices.md');
  await fedo.caretInFirst();
  for (const line of lines) { await fedo.key('Enter'); await fedo.insert(line); }
  // a `$` typed in front of a line that already ends in one
  await fedo.page.locator('.pane.active .ProseMirror > p', { hasText: '5 تا 10$' }).evaluate((p) => { getSelection().setPosition(p.firstChild, 0); });
  await fedo.insert('$');
  await wait(SETTLE);
  await fedo.save();
  await fedo.reopen('prices.md');
  assert.equal(await fedo.text(), ['first', '$5 تا 10$', ...lines.slice(1)].join('\n'));
});
