// The names the assistant suggests while a tab is being renamed: where they open (#244) and when they are offered (#245).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Fedo, SETTLE, until, wait } from '../helpers/app.mjs';
import { events, refuse, send, startService } from '../helpers/ai-service.mjs';

const NAMES = ['First Idea', 'Second Idea', 'Third Idea', 'نام یکم', 'نام دوم', 'نام سوم'];
const TEXT = 'این سند درباره‌ی چند چیز است\n';
const many = Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`doc-${String(i + 1).padStart(2, '0')}.md`, TEXT]));
const list = (fedo) => fedo.page.evaluate(() => {
  const box = (node) => { const { top, bottom } = node.getBoundingClientRect(); return { top, bottom }; };
  const node = document.querySelector('.fd-names');
  return node && { ...box(node), field: box(document.querySelector('.t-rename')), rows: [...node.querySelectorAll('.fd-nrow')].map(box), inner: box(node.querySelector('.cs')), window: innerHeight };
});
const isInWindow = ({ top, bottom, window }) => top >= 0 && bottom <= window;

async function withNames({ files = many, settings = {}, reply = (_q, response) => { send(response, events(NAMES.join('\n'))); } }, run) {
  const service = await startService(reply);
  const fedo = await Fedo.start({ files, settings: { verticalTabs: true, aiProvider: 'oai', aiBaseUrl: service.base, aiOaiModel: 'm', aiNoticeOk: true, ...settings } });
  try { await run(fedo); assert.deepEqual(fedo.errors, []); } finally { await fedo.quit(); service.stop(); }
}
async function rename(fedo, name) {
  await fedo.page.locator('.tab', { hasText: name }).dblclick();
  await fedo.page.locator('.t-rename').waitFor();
  await wait(100);
}
const ask = (fedo) => fedo.page.locator('.fd-namebtn').click();

test('near the bottom of the window every name is in sight, over the field (#244)', () => withNames({}, async (fedo) => {
  await rename(fedo, 'doc-40');
  const button = await list(fedo);
  assert.ok(isInWindow(button), JSON.stringify(button));
  await ask(fedo);
  const shown = await until(() => list(fedo), (now) => now?.rows.length === 6);
  assert.equal(shown.rows.length, 6);
  assert.ok(isInWindow(shown) && shown.bottom <= shown.field.top, JSON.stringify(shown));
  for (const row of shown.rows) assert.ok(row.top >= shown.top && row.bottom <= shown.bottom);
  // with room below it stays there
  await fedo.key('Escape');
  await fedo.page.locator('#vtabs-list').evaluate((node) => { node.scrollTop = 0; });
  await rename(fedo, 'doc-02');
  await ask(fedo);
  const low = await until(() => list(fedo), (now) => now?.rows.length === 6);
  assert.ok(low.top >= low.field.bottom && isInWindow(low), JSON.stringify(low));
}));

test('a message near the bottom is in sight too, right over the field (#244)', () => withNames({ reply: (_q, response) => { refuse(response, 'no such model'); } }, async (fedo) => {
  await rename(fedo, 'doc-40');
  await ask(fedo);
  await fedo.page.locator('.fd-nmsg').waitFor();
  const shown = await list(fedo);
  assert.ok(isInWindow(shown) && shown.bottom <= shown.field.top && shown.field.top - shown.bottom < 12, JSON.stringify(shown));
}));

test('in a low window the names scroll, and the arrow keys keep the chosen one in sight (#244)', () => withNames({}, async (fedo) => {
  await fedo.app.evaluate(({ BrowserWindow }) => { const [win] = BrowserWindow.getAllWindows(); win.setMinimumSize(300, 200); win.setSize(1000, 330); });
  await wait(300);
  await rename(fedo, 'doc-40');
  await ask(fedo);
  const shown = await until(() => list(fedo), (now) => now?.rows.length === 6);
  assert.ok(isInWindow(shown), JSON.stringify(shown));
  for (let i = 0; i < 6; i++) {
    await fedo.key('ArrowDown');
    const { rows, inner } = await list(fedo);
    assert.ok(rows[i].top >= inner.top - 1 && rows[i].bottom <= inner.bottom + 1, `name ${i + 1}`);
  }
}));

test('a document without text gets no suggestions, one with text does (#245)', () => withNames({
  files: { 'empty.md': '', 'lines.md': '<br />\n\n<br />\n\n<br />\n\n<br />\n', 'two.md': 'two words\n', 'text.md': TEXT }, settings: { verticalTabs: false },
}, async (fedo) => {
  const icon = async (name) => {
    await fedo.page.locator('.tab', { hasText: name }).click({ button: 'right' });
    const html = await fedo.page.locator('.menu .mi', { hasText: 'Rename' }).innerHTML();
    await fedo.key('Escape');
    return html;
  };
  for (const name of ['empty.md', 'lines.md', 'two.md']) {
    await rename(fedo, name);
    assert.equal(await fedo.page.locator('.fd-names').count(), 0, name);
    await fedo.key('Escape');
  }
  assert.equal(await icon('empty.md'), await icon('two.md'));
  assert.notEqual(await icon('empty.md'), await icon('text.md'));
  await rename(fedo, 'text.md');
  assert.equal(await fedo.page.locator('.fd-namebtn').count(), 1);
  await fedo.key('Escape');
  await rename(fedo, 'empty.md');
  await fedo.page.keyboard.press('ControlOrMeta+a');
  await fedo.type('named');
  await fedo.key('Enter');
  assert.ok(await until(async () => (await fedo.tabs()).some((tab) => tab.name === 'named.md')));
  await wait(SETTLE);
}));
