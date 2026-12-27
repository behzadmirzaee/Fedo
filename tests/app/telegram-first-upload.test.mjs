// What happens to Telegram while a document's first upload is on its way: it still gets one message there (#224).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { until, wait } from '../helpers/app.mjs';
import { connect, disconnect, telegramState, withTelegramDoc } from '../helpers/telegram.mjs';

const keep = (page, text, doc) => page.evaluate(([md, id, seen]) => window.api.tgKeep('New.md', md, id, false, seen), [text, doc?.id, doc?.version]);
const fileOf = async (page, { id }) => (await telegramState(page)).files.find((file) => file.id === id);
const idle = async (page, doc) => {
  assert.ok(await until(async () => !(await fileOf(page, doc)).sending), 'the upload has ended');
};
const arrived = (page, doc) => until(async () => { const file = await fileOf(page, doc); return file.sent && !file.pending; });
const SENT = { bot: 7, method: 'sendDocument' };
const EDITED = { bot: 7, method: 'editMessageMedia' };

/** a new document whose first upload has reached Telegram, without the answer yet; `answer` gives it */
async function startUpload(page, telegram) {
  const answer = telegram.hold();
  const doc = await keep(page, 'first\n');
  assert.ok(await until(() => telegram.uploads.length === 1), 'the upload has started');
  return { doc, answer };
}

test('disconnected during the first upload, the same bot goes on with that message (#224)', withTelegramDoc('one\n', async ({ page }, { telegram }) => {
  const { doc, answer } = await startUpload(page, telegram);
  await disconnect(page);
  answer();
  await idle(page, doc);
  await connect(page, telegram, 7);
  assert.ok(await arrived(page, doc));
  await wait(1500);
  assert.deepEqual(telegram.uploads, [SENT]);
  await keep(page, 'second\n', doc);
  assert.ok(await until(() => telegram.uploads.length > 1));
  assert.deepEqual(telegram.uploads, [SENT, EDITED]);
}));

test('switched off and on during the first upload, there is one message (#224)', withTelegramDoc('one\n', async ({ page }, { telegram }) => {
  const { doc, answer } = await startUpload(page, telegram);
  await page.evaluate(() => window.api.tgEnable(false));
  answer();
  await idle(page, doc);
  await page.evaluate(() => window.api.tgEnable(true));
  assert.ok(await arrived(page, doc));
  await wait(1500);
  assert.deepEqual(telegram.uploads, [SENT]);
}));

test('another bot connected during the first upload gets its own message (#224)', withTelegramDoc('one\n', async ({ page }, { telegram }) => {
  const { doc, answer } = await startUpload(page, telegram);
  await disconnect(page);
  await connect(page, telegram, 8);
  answer();
  assert.ok(await arrived(page, doc));
  const toNew = telegram.uploads.filter(({ bot }) => bot === 8);
  assert.ok(toNew.every(({ method }) => method === 'sendDocument'));
  assert.ok(telegram.last.includes('first'));
}));

test('saved again during the first upload, the second save goes into the same message (#224)', withTelegramDoc('one\n', async ({ page }, { telegram }) => {
  const { doc, answer } = await startUpload(page, telegram);
  await keep(page, 'second\n', doc);
  answer();
  assert.ok(await until(() => telegram.uploads.length > 1));
  assert.ok(await arrived(page, doc));
  await wait(1500);
  assert.deepEqual(telegram.uploads, [SENT, EDITED]);
  assert.ok(telegram.last.includes('second'));
}));
