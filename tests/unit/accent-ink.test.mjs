// What is written on a theme's accent colour takes --accent-fg: many accents are too light for white.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import '../helpers/ts.mjs';

const { contrast, themePalette } = await import('../../renderer/src/contrast.ts');
const SOURCE = new URL('../../renderer/src/', import.meta.url);
const read = (name) => readFileSync(new URL(name, SOURCE), 'utf8');

test('--accent-fg reads well on the accent in every theme (#170)', () => {
  const pairs = [...read('themes.css').matchAll(/--accent: (#[0-9a-f]{6});[^}]*?--accent-fg: (#[0-9a-f]{6});/gi)].map(([, accent, accentFg]) => ({ accent, accentFg }));
  const extra = JSON.parse(read('mt-themes.json')).map(([, , dark, bg, main, sub, subAlt, text, error]) => themePalette({ dark: Boolean(dark), bg, main, sub, subAlt, text, error }));
  assert.equal(pairs.length + extra.length, 192);
  assert.deepEqual([...pairs, ...extra].filter(({ accent, accentFg }) => contrast(accentFg, accent) < 4.49), []);
});

test('nothing is written in plain white on the accent (#170)', () => {
  const rules = readdirSync(SOURCE).filter((name) => name.endsWith('.css')).flatMap((name) => read(name).match(/[^{}]+\{[^{}]*\}/g) ?? []);
  const white = rules.filter((rule) => /background(-color)?: var\(--accent\)/.test(rule) && /[\s;{]color: (#fff\b|#ffffff\b|white\b)/i.test(rule));
  assert.deepEqual(white.map((rule) => rule.trim()), []);
});
