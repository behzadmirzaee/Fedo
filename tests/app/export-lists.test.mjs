// Lists in HTML and PDF (#164): the box of a task takes the place of the bullet, on the line of its text.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { exported } from '../helpers/export.mjs';
import { withFedo } from '../helpers/app.mjs';

const LISTS = '* plain\n* [ ] open\n* [x] done\n  * [ ] deeper\n\n1. [ ] numbered\n2. plain number\n\n* مورد ساده\n* [ ] تسک فارسی\n';

for (const dirMode of ['auto', 'rtl', 'ltr']) {
  test(`a task is as high as any other item, with its box outside the text: ${dirMode} (#164)`, withFedo({ files: { 'a.md': LISTS }, settings: { dirMode } }, async (fedo) => {
    const items = await exported(fedo, () => [...document.querySelectorAll('li')].map((li) => {
      const line = li.querySelector('p') ?? li;
      const { height, top } = line.getBoundingClientRect();
      const { listStyleType, listStylePosition } = getComputedStyle(li);
      return { text: line.innerText.trim(), checked: li.dataset.checked ?? null, height: Math.round(height), drop: Math.round(top - li.getBoundingClientRect().top), mark: listStyleType.replace(/["\s]/g, ''), place: listStylePosition };
    }));
    assert.deepEqual(items.map(({ text, checked }) => [text, checked]), [['plain', null], ['open', 'false'], ['done', 'true'], ['deeper', 'false'], ['numbered', 'false'], ['plain number', null], ['مورد ساده', null], ['تسک فارسی', 'false']]);
    for (const { text, checked, height, drop, mark, place } of items) {
      assert.deepEqual([height, drop], [items[0].height, items[0].drop], `${text} starts on the first line of its item`);
      if (checked) assert.deepEqual([mark, place], [checked === 'true' ? '☑' : '☐', 'outside'], text);
    }
    assert.deepEqual(fedo.errors, []);
  }));
}
