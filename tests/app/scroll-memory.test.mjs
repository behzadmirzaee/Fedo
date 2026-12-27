// Every document comes back where it was left: the front tab, the ones behind it and both sides of a split view.
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { Fedo, SETTLE, until, wait } from '../helpers/app.mjs';

const running = new Set();
const start = async (options) => { const fedo = await Fedo.start(options); running.add(fedo); return fedo; };
after(async () => { for (const fedo of running) await fedo.quit(); });

async function restart(fedo) {
  await fedo.closeWindow();
  running.delete(fedo);
  return start({ profile: fedo.profile, folder: fedo.dir });
}
const long = (name) => `# ${name}\n\n${Array.from({ length: 120 }, (_, i) => `${name} paragraph ${i}\n`).join('\n')}`;
const files = { 'a.md': long('a'), 'b.md': long('b'), 'c.md': long('c') };
const FRONT = '.pane.active';
const BESIDE = '.pane.shown:not(.active)';

const top = (fedo, pane = FRONT) => fedo.page.evaluate((selector) => Math.round(document.querySelector(selector).scrollTop), pane);
async function scrollTo(fedo, y, pane = FRONT) {
  await fedo.page.evaluate(([selector, to]) => { document.querySelector(selector).scrollTop = to; }, [pane, y]);
  await wait(150);
}
/** the place once it has settled: something may still move the page after it was put back */
async function settledTop(fedo, y, pane = FRONT) {
  await until(() => top(fedo, pane), (now) => now === y, 2000);
  await wait(300);
  return top(fedo, pane);
}

test('after a restart the front tab and the tabs behind it are where they were (#196)', async () => {
  let fedo = await start({ files });
  await fedo.open('a.md');
  await scrollTo(fedo, 1500);
  await fedo.open('b.md');
  await scrollTo(fedo, 900);
  await fedo.open('c.md');
  await scrollTo(fedo, 1200);

  fedo = await restart(fedo);
  assert.equal(await settledTop(fedo, 1200), 1200);
  await fedo.open('a.md');
  assert.equal(await settledTop(fedo, 1500), 1500);

  fedo = await restart(fedo); // b.md was not looked at this time
  assert.equal(await settledTop(fedo, 1500), 1500);
  await fedo.open('b.md');
  assert.equal(await settledTop(fedo, 900), 900);
  await fedo.open('c.md');
  assert.equal(await settledTop(fedo, 1200), 1200);
  assert.deepEqual(fedo.errors, []);
});

test('after a restart both sides of a split view are where they were (#196)', async () => {
  let fedo = await start({ files });
  await fedo.open('b.md');
  await fedo.page.locator('.tab', { hasText: 'a.md' }).click({ button: 'right' });
  await fedo.page.getByText('beside', { exact: false }).first().click();
  await until(() => fedo.page.evaluate(() => document.body.classList.contains('split-on')));
  await wait(SETTLE);
  await scrollTo(fedo, 700);
  await scrollTo(fedo, 1300, BESIDE);

  fedo = await restart(fedo);
  assert.equal(await settledTop(fedo, 700), 700);
  assert.equal(await settledTop(fedo, 1300, BESIDE), 1300);
});

test('after a restart the source editor is where it was (#196)', async () => {
  let fedo = await start({ files: { 'a.md': files['a.md'] } });
  await fedo.key('Control+/');
  await until(() => fedo.page.evaluate(() => document.querySelector('.pane.active').classList.contains('source-mode')));
  await wait(SETTLE);
  await scrollTo(fedo, 1000);

  fedo = await restart(fedo);
  assert.ok(await fedo.page.evaluate(() => document.querySelector('.pane.active').classList.contains('source-mode')));
  assert.equal(await settledTop(fedo, 1000), 1000);
});
