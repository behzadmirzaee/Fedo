// The messages have to stand out from the page and read well in every theme, the 187 extra ones included.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import '../helpers/ts.mjs';

const { contrast, themePalette } = await import('../../renderer/src/contrast.ts');
const { messageColors } = await import('../../renderer/src/message-ink.ts');

const BUILT_IN = [
  ['light', '#ffffff', '#1d1d1f', '#0066dd'], ['dark', '#1e1f22', '#dcdde1', '#6ea8fe'], ['sepia', '#f7f1e3', '#3b2f22', '#9a5b13'],
  ['nord', '#2e3440', '#e5e9f0', '#88c0d0'], ['garden', '#fbfdf9', '#1d2a20', '#2f7d4f'],
].map(([id, bg, fg, accent]) => ({ id, bg, fg, accent }));
const EXTRA = JSON.parse(readFileSync(new URL('../../renderer/src/mt-themes.json', import.meta.url), 'utf8'))
  .map(([id, , dark, bg, main, sub, subAlt, text, error]) => ({ id, ...themePalette({ dark: Boolean(dark), bg, main, sub, subAlt, text, error }) }));
const THEMES = [...BUILT_IN, ...EXTRA];

const all = (check) => THEMES.flatMap((theme) => check(messageColors(theme), theme).map((problem) => `${theme.id}: ${problem}`));
const least = (colors, min, pairs) => pairs.filter(([text, under]) => contrast(colors[text], colors[under]) < min - 0.01).map(([text, under]) => `${text} on ${under} is ${contrast(colors[text], colors[under]).toFixed(2)}`);

test('a message stands out from the page in every theme', () => {
  assert.equal(THEMES.length, 192);
  assert.deepEqual(all((colors, { bg }) => (contrast(colors['--msg-bg'], bg) < 5 ? [contrast(colors['--msg-bg'], bg).toFixed(2)] : [])), []);
});

test('its text and the labels of its buttons read well in every theme', () => {
  assert.deepEqual(all((colors) => least(colors, 4.5, [
    ['--msg-fg', '--msg-bg'], ['--msg-muted', '--msg-bg'], ['--msg-inset-ink', '--msg-inset'], ['--msg-inset-muted', '--msg-inset'], ['--msg-done-ink', '--msg-done'],
    ...['--msg-btn', '--msg-hover', '--msg-press', '--msg-key'].map((under) => ['--msg-ink', under]),
    ...['info', 'warn', 'err', 'ok'].flatMap((kind) => [[`--note-${kind}-ink`, `--note-${kind}`], [`--note-${kind}-soft`, `--note-${kind}`], [`--note-${kind}-btn-ink`, `--note-${kind}-btn`]]),
  ])), []);
});

test('its button looks pressable, and the ring of the save card is seen, in every theme', () => {
  assert.deepEqual(all((colors) => [...least(colors, 1.25, [['--msg-btn', '--msg-bg']]), ...least(colors, 3, [['--msg-accent', '--msg-bg']])]), []);
});
