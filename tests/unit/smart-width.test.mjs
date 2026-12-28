import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../helpers/ts.mjs';

const { classicLettersFor, codeNeed, pageWidthNow, pictureNeed, tableNeed, textWidth, widestStep, wideStep } = await import('../../renderer/src/smart-width.ts');
const { widthInLetters } = await import('../../renderer/src/page-width-upgrade.ts');
const look = { smartWidth: true, lineLetters: 75, classicLetters: 95, fontSize: 17, theme: 'light' };
const column = (natural) => ({ natural, header: 60, word: 60 });

test('both kinds of page are as wide as their letters, whatever the text size', () => {
  assert.equal(pageWidthNow(look), 706);
  assert.equal(pageWidthNow({ ...look, fontSize: 20 }), 808);
  assert.equal(pageWidthNow({ ...look, theme: 'sepia' }), 19 * 34 + 128);
  assert.deepEqual([55, 95].map((lineLetters) => pageWidthNow({ ...look, lineLetters })), [424 + 128, 732 + 128]);
  assert.equal(pageWidthNow({ ...look, smartWidth: false }), 860);
  assert.equal(pageWidthNow({ ...look, smartWidth: false, fontSize: 20 }), Math.round(20 * 34 * 95 / 75) + 128);
});

test('a page from before, in pixels, gets the letters that keep it about as wide', () => {
  assert.deepEqual([560, 720, 860, 1040, 1440, 1600].map((page) => classicLettersFor(page, 17)), [55, 75, 95, 120, 170, 190]);
  assert.deepEqual([classicLettersFor(1600, 12), classicLettersFor(560, 32)], [200, 55], 'within what the slider can show');
  const before = { fontSize: 17, theme: 'light', userDefaults: null };
  assert.deepEqual(widthInLetters({ pageWidth: 1440 }, before), { classicLetters: 170 });
  assert.deepEqual(widthInLetters({ pageWidth: 1440 }, { ...before, theme: 'sepia' }), { classicLetters: 150 });
  assert.deepEqual(widthInLetters({ pageWidth: 'wide' }, before), { classicLetters: 95 });
  assert.deepEqual(widthInLetters({}, { ...before, userDefaults: { fontSize: 20, pageWidth: 1040, smartWidth: false } }), { classicLetters: 95, userDefaults: { fontSize: 20, smartWidth: false, classicLetters: 100 } });
});

test('a block gets the first step that holds it', () => {
  const text = textWidth(17, 75);
  assert.deepEqual([text, text + 1, 867, 868, 1300, 1301].map((need) => wideStep(need, text)), [null, 'mid', 'mid', 'large', 'large', 'full']);
  assert.equal(wideStep(560, text, 540), 'mid', 'in a list, where a block is narrower than the text');
  assert.deepEqual([widestStep([null, 'large', 'mid']), widestStep([null, null])], ['large', null]);
});

test('a table asks for its columns, but a long text column for no more than a readable one', () => {
  assert.equal(tableNeed([column(100), column(200)], 17), 308);
  assert.equal(tableNeed([column(100), column(4000)], 17), 428);
  assert.equal(tableNeed([column(4000)], 17), 0);
});

test('code asks for its longest line, a picture only when it is wider than high', () => {
  assert.equal(codeNeed('', 17), 0);
  assert.ok(codeNeed(`a\n${'x'.repeat(100)}\nb`, 17) > 900);
  assert.equal(codeNeed('\tx', 17), codeNeed('    x', 17));
  assert.deepEqual([pictureNeed(1600, 900), pictureNeed(900, 1600)], [1600, 0]);
});
