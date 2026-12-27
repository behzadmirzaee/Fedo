import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../helpers/ts.mjs';

const { TELEGRAM_OFF, savedInTelegram } = await import('../../renderer/src/telegram-state.ts');

const stateWith = (file) => ({ ...TELEGRAM_OFF, files: [{ id: 'x', kept: false, sent: false, ...file }] });
const doc = { telegramId: 'x', fromTelegram: true };

test('a document in Telegram has a saved text when Fedo or the chat holds one (#194)', () => {
  assert.equal(savedInTelegram(stateWith({ kept: true }), doc), true);
  assert.equal(savedInTelegram(stateWith({ sent: true }), doc), true);
  assert.equal(savedInTelegram(stateWith({}), doc), false);
  assert.equal(savedInTelegram(TELEGRAM_OFF, doc), false);
});

test('a draft that is only sent along was never saved (#194)', () => {
  assert.equal(savedInTelegram(stateWith({ sent: true }), { telegramId: 'x', fromTelegram: false }), false);
  assert.equal(savedInTelegram(stateWith({ sent: true }), { telegramId: undefined }), false);
});
