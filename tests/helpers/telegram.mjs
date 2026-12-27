// A stand-in for Telegram, and an app that is connected to it with one document saved there alone.
import { createServer } from 'node:http';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Fedo } from './app.mjs';

const ID = 'doc-1';
const NAME = 'Doc.md';
const CHAT = 42;

/** takes every document and remembers the last request that carried one */
async function startServer() {
  const server = createServer((request, response) => {
    const parts = [];
    request.on('data', (part) => parts.push(part));
    request.on('end', () => {
      if (/sendDocument|editMessageMedia/.test(request.url)) api.last = Buffer.concat(parts).toString('utf8');
      response.setHeader('Content-Type', 'application/json');
      response.end(JSON.stringify({ ok: true, result: { message_id: 1, document: { file_id: 'file' } } }));
    });
  });
  const api = { last: '', stop: () => { server.closeAllConnections(); server.close(); } };
  await new Promise((done) => { server.listen(0, '127.0.0.1', done); });
  api.url = `http://127.0.0.1:${server.address().port}`;
  return api;
}

/** one test with its own app and its own Telegram; `text` is what the document was saved with */
export const withTelegramDoc = (text, run) => async () => {
  const telegram = await startServer();
  const folder = mkdtempSync(join(tmpdir(), 'fedo-telegram-'));
  const copy = join(folder, 'profile', 'telegram-docs', `${ID}.md`);
  const state = {
    enabled: true, scope: 'mine', token: { enc: false, v: Buffer.from(`123456:${'x'.repeat(35)}`).toString('base64') },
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
