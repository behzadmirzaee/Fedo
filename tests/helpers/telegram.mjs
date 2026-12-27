// A stand-in for Telegram, and an app that is connected to it with one document saved there alone.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Fedo, until } from './app.mjs';

const ID = 'doc-1';
const NAME = 'Doc.md';
const CHAT = 42;
/** the bots this Telegram knows, by the number their token starts with */
const BOTS = { 123456: 7, 654321: 8 };
export const tokenOf = (bot) => `${Object.keys(BOTS).find((number) => BOTS[number] === bot)}:${'x'.repeat(35)}`;

/** takes every document and remembers the requests that carried one; `code` is what the person sends the bot with Start */
export async function startServer() {
  const server = createServer((request, response) => {
    const parts = [];
    request.on('data', (part) => parts.push(part));
    request.on('end', async () => {
      const [, number, method] = /bot(\d+):[^/]*\/(\w+)/.exec(request.url) ?? [];
      if (/sendDocument|editMessageMedia/.test(method)) {
        api.last = Buffer.concat(parts).toString('utf8');
        api.uploads.push({ bot: BOTS[number], method });
        await api.held;
      }
      const answer = (result) => { response.end(JSON.stringify({ ok: true, result })); };
      response.setHeader('Content-Type', 'application/json');
      if (method === 'getMe') answer({ id: BOTS[number], username: `bot_${BOTS[number]}`, first_name: 'Bot' });
      else if (method === 'getUpdates') setTimeout(() => { answer(started()); }, 100);
      else answer({ message_id: 1, document: { file_id: 'file' } });
    });
  });
  const person = { id: CHAT, first_name: 'Someone' };
  const started = () => (api.code ? [{ update_id: 1, message: { from: person, chat: { id: CHAT, type: 'private' }, text: `/start ${api.code}` } }] : []);
  const api = { last: '', uploads: [], code: '', held: null, stop: () => { server.closeAllConnections(); server.close(); } };
  await new Promise((done) => { server.listen(0, '127.0.0.1', done); });
  /** documents arrive, but their answer waits until the returned function is called */
  api.hold = () => {
    const { promise, resolve } = Promise.withResolvers();
    api.held = promise;
    return () => { api.held = null; resolve(); };
  };
  api.url = `http://127.0.0.1:${server.address().port}`;
  return api;
}

/** one test with its own app and its own Telegram; `text` is what the document was saved with */
export const withTelegramDoc = (text, run) => async () => {
  const telegram = await startServer();
  const folder = mkdtempSync(join(tmpdir(), 'fedo-telegram-'));
  const copy = join(folder, 'profile', 'telegram-docs', `${ID}.md`);
  const state = {
    enabled: true, scope: 'mine', token: { enc: false, v: Buffer.from(tokenOf(7)).toString('base64') },
    bot: { id: 7, username: 'fedo_bot' }, owner: { chatId: CHAT, name: 'Someone' },
    files: { [ID]: { path: copy, name: NAME, on: true, messageId: 1, to: `7:${CHAT}`, sentAt: 1 } },
  };
  process.env.FEDO_TELEGRAM_API = telegram.url;
  const files = { 'a.md': 'other\n', 'profile/telegram.json': JSON.stringify(state), [`profile/telegram-docs/${ID}.md`]: text };
  const fedo = await Fedo.start({ folder, files, open: ['a.md'] });
  try { await run(fedo, { id: ID, telegram, saved: () => readFileSync(copy, 'utf8') }); } finally {
    await fedo.quit();
    telegram.stop();
    delete process.env.FEDO_TELEGRAM_API;
  }
};

export const telegramState = (page) => page.evaluate(() => window.api.tgState());
export async function disconnect(page) {
  await page.evaluate(() => window.api.tgDisconnect());
  await until(async () => (await telegramState(page)).bot === null);
}
export async function connect(page, telegram, bot) {
  assert.deepEqual(await page.evaluate((token) => window.api.tgToken(token), tokenOf(bot)), { ok: true });
  await page.evaluate(() => window.api.tgPair('hello'));
  telegram.code = new URL((await telegramState(page)).pairing.link).searchParams.get('start');
  assert.ok(await until(async () => (await telegramState(page)).owner !== null), 'connected again');
}
