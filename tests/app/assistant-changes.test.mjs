// A change the assistant made leaves no icon beside the text; the history panel lists it (#246).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Fedo, SETTLE, until, wait } from '../helpers/app.mjs';
import { events, send, startService } from '../helpers/ai-service.mjs';

const TABLE = '| left | right |\n| - | - |\n| one two three four | other words here |';
const rows = (page) => page.locator('.h-ai .fd-it');
async function openList(page) {
  await page.locator('#btn-history').click();
  await page.locator('.h-tabs [role="tab"]').last().click();
}
/** what stands in the text besides the text */
const extras = (fedo) => fedo.page.evaluate(() => document.querySelectorAll('.pane.active .ProseMirror :is(.fd-gut, .fd-mk, .fd-rel, [class*="fd-"])').length);
async function change(fedo, selector) {
  await fedo.page.locator(`.pane.active .ProseMirror ${selector}`).first().click({ clickCount: 3 });
  await fedo.key('Control+j');
  await fedo.page.locator('[role="menuitem"]', { hasText: 'Make shorter' }).first().click();
}

test('a paragraph and a table: no icon after the change or after opening again, and the list still works (#246)', async () => {
  let n = 0;
  const service = await startService((_question, response) => { send(response, events(`SHORT ${++n} text`)); });
  const files = { 'a.md': `one two three four five six seven\n\n${TABLE}\n\nlast line\n`, 'b.md': 'b\n' };
  const settings = { aiProvider: 'oai', aiBaseUrl: service.base, aiOaiModel: 'm', aiNoticeOk: true, aiPreview: false, aiMarks: true };
  const fedo = await Fedo.start({ files, settings });
  let again;
  try {
    await fedo.open('a.md');
    await change(fedo, '> p');
    assert.ok(await until(async () => (await fedo.text()).includes('SHORT 1 text')));
    await change(fedo, 'td p');
    assert.ok(await until(async () => (await fedo.text()).includes('SHORT 2 text')), await fedo.text());
    await fedo.key('Escape');
    await wait(SETTLE);
    assert.equal(await extras(fedo), 0);
    await fedo.save();
    await fedo.closeWindow();

    again = await Fedo.start({ folder: fedo.dir, profile: fedo.profile, open: ['a.md'] });
    await until(async () => (await again.text()).includes('SHORT 1'));
    await openList(again.page);
    assert.equal(await until(() => rows(again.page).count(), (count) => count === 2), 2);
    assert.equal(await extras(again), 0);
    const first = rows(again.page).filter({ hasText: 'one two three four five' });
    await first.locator('button', { hasText: 'Show in text' }).click();
    assert.equal(await until(() => again.page.locator('.pane.active .fd-hl').innerText().catch(() => ''), Boolean), 'SHORT 1 text');
    await first.locator('button', { hasText: 'Before and after' }).click();
    assert.match(await again.page.locator(".h-ai").innerText(), /SHORT/);
    await again.page.locator('.h-ai button', { hasText: 'Revert this change' }).click();
    assert.ok(await until(async () => (await again.text()).includes('one two three four five six seven')));
    assert.deepEqual([...fedo.errors, ...again.errors], []);
  } finally { await (again ?? fedo).quit(); service.stop(); }
});
