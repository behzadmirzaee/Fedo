// The settings at work on the page: at the start, after a restart and in the other window.
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Fedo, openSettings, secondWindow, until } from '../helpers/app.mjs';

const running = new Set();
const start = async (options) => { const fedo = await Fedo.start(options); running.add(fedo); return fedo; };
after(async () => { for (const fedo of running) await fedo.quit(); });

const FILES = { 'a.md': 'some text\n' };
const saved = (fedo) => JSON.parse(readFileSync(join(fedo.profile, 'settings.json'), 'utf8'));
const look = (page) => page.evaluate(() => {
  const root = document.documentElement;
  const css = getComputedStyle(root);
  const value = (name) => css.getPropertyValue(name).trim();
  return {
    theme: root.dataset.theme, custom: root.dataset.custom ?? null, bg: value('--bg'),
    size: value('--text-size'), width: value('--page-width'), line: value('--line-height'), zoom: value('--zoom'),
    text: value('--font-text'), head: value('--font-head'), ui: value('--font-ui'),
    spell: document.querySelector('.ProseMirror').getAttribute('spellcheck'),
    off: [...document.body.classList].filter((name) => name.startsWith('no-ext-')).sort(),
  };
});
async function pickTheme(fedo, name) {
  await openSettings(fedo, 'look');
  await fedo.page.locator(`.pref-theme[title="${name}"]`).click();
  await fedo.key('Escape');
}
/** a profile with a theme file of the person's own */
function ownTheme(settings = {}) {
  const folder = mkdtempSync(join(tmpdir(), 'fedo-test-'));
  const profile = join(folder, 'profile');
  mkdirSync(join(profile, 'themes'), { recursive: true });
  writeFileSync(join(profile, 'themes', 'mine.css'), ':root { --bg: #123456; }\n');
  writeFileSync(join(profile, 'settings.json'), JSON.stringify({ langChosen: true, logoChosen: true, welcomed: true, memeLogosOffered: true, uiLang: 'en', ...settings }));
  return { folder, profile };
}

test('the saved look is on the page from the start', async () => {
  const fedo = await start({ files: FILES, settings: {
    theme: 'mt:alpine', fontSize: 21, pageWidth: 700, lineHeight: 1.5, zoom: 1.25, textFont: 'Tahoma', textFontEn: 'Georgia', uiFont: 'Arial',
    spellcheck: true, extColor: false, extTranslate: false,
  } });
  const now = await look(fedo.page);
  assert.equal(now.custom, '1');
  assert.deepEqual([now.size, now.width, now.line, now.zoom], ['21px', '699px', '1.5', '1.25']);
  assert.match(now.text, /Tahoma.*Georgia/);
  assert.equal(now.head, now.text);
  assert.match(now.ui, /Arial/);
  assert.equal(now.spell, 'true');
  assert.deepEqual(now.off, ['no-ext-color', 'no-ext-translate']);
  assert.deepEqual(fedo.errors, []);
});

test('a theme picked in the settings shows in both windows and is there after a restart', async () => {
  let fedo = await start({ files: FILES });
  const other = await secondWindow(fedo);
  await pickTheme(fedo, 'Nord');
  assert.equal((await look(fedo.page)).theme, 'nord');
  assert.equal((await until(() => look(other), (now) => now.theme === 'nord')).theme, 'nord');
  assert.ok(await until(() => saved(fedo).theme === 'nord'));
  await other.close();
  await fedo.closeWindow();
  running.delete(fedo);
  fedo = await start({ profile: fedo.profile, folder: fedo.dir });
  assert.equal((await look(fedo.page)).theme, 'nord');
  assert.deepEqual(fedo.errors, []);
});

test('a theme file of one\'s own works from the start and in the other window', async () => {
  const fedo = await start({ files: FILES, ...ownTheme() });
  const other = await secondWindow(fedo);
  await pickTheme(fedo, 'mine');
  assert.equal((await look(fedo.page)).bg, '#123456');
  assert.equal((await until(() => look(other), (now) => now.bg === '#123456')).bg, '#123456');
  await pickTheme(fedo, 'Light');
  const light = await look(fedo.page);
  assert.equal(light.custom, null);
  assert.notEqual(light.bg, '#123456');
  assert.deepEqual(fedo.errors, []);
});

test('turning the spell check on reaches the documents of the other window', async () => {
  const fedo = await start({ files: FILES });
  const other = await secondWindow(fedo);
  await openSettings(fedo, 'write');
  await fedo.page.getByRole('switch', { name: 'English spell check' }).click();
  assert.equal((await look(fedo.page)).spell, 'true');
  assert.equal((await until(() => look(other), (now) => now.spell === 'true')).spell, 'true');
  assert.deepEqual(fedo.errors, []);
});
