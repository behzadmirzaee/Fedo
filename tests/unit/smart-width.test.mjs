import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../helpers/ts.mjs';

const { codeNeed, pageWidthNow, pictureNeed, smartText, tableNeed, widestStep, wideStep } = await import('../../renderer/src/smart-width.ts');
const look = { smartWidth: true, lineLetters: 75, pageWidth: 860, fontSize: 17, theme: 'light' };
const column = (natural) => ({ natural, header: 60, word: 60 });

test('the smart page follows the text size; a chosen width does not', () => {
  assert.equal(pageWidthNow(look), 706);
  assert.equal(pageWidthNow({ ...look, fontSize: 20 }), 808);
  assert.equal(pageWidthNow({ ...look, theme: 'sepia' }), 19 * 34 + 128);
  assert.deepEqual([55, 95].map((lineLetters) => pageWidthNow({ ...look, lineLetters })), [424 + 128, 732 + 128]);
  assert.equal(pageWidthNow({ ...look, smartWidth: false, fontSize: 20 }), 860);
});

test('a block gets the first step that holds it', () => {
  const text = smartText(17, 75);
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
