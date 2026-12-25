// The parts of Electron and the system that tests of the page do not touch (#130).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { Fedo, until } from '../helpers/app.mjs';

/** answers the system's window for opening files; gives the folders it was asked to start in */
const answerOpen = (fedo, paths) => fedo.app.evaluate(({ dialog }, answers) => {
  globalThis.started = [];
  dialog.showOpenDialog = async (_win, { defaultPath }) => {
    globalThis.started.push(defaultPath);
    const path = answers.shift();
    return { canceled: !path, filePaths: path ? [path] : [] };
  };
}, paths);
const started = (fedo) => fedo.app.evaluate(() => globalThis.started);

test('Ctrl+O starts in the folder used last, also after a restart (#130)', async () => {
  const fedo = await Fedo.start({ files: { 'a.md': 'first\n', 'deep/b.md': 'second\n' }, open: ['a.md'] });
  let again;
  try {
    await answerOpen(fedo, [fedo.path('deep/b.md')]);
    await fedo.key('Control+o');
    assert.ok(await until(async () => (await fedo.text()) === 'second'));
    await fedo.key('Control+o');
    assert.deepEqual(await until(() => started(fedo), (list) => list.length === 2), [fedo.dir, join(fedo.dir, 'deep')]);
    await fedo.closeWindow();
    again = await Fedo.start({ folder: fedo.dir, profile: fedo.profile });
    await answerOpen(again, []);
    await again.key('Control+o');
    assert.deepEqual(await until(() => started(again), (list) => list.length), [join(fedo.dir, 'deep')]);
  } finally { await (again ?? fedo).quit(); }
});

test('a Telegram token is taken from the clipboard and comes back after a restart (#130)', async () => {
  const token = `1234567:${'a'.repeat(35)}`;
  const asked = [];
  const server = createServer((request, response) => {
    asked.push(request.url);
    response.writeHead(200, { 'content-type': 'application/json' });
    response.end(JSON.stringify({ ok: true, result: request.url.endsWith('/getMe') ? { id: 1234567, is_bot: true, username: 'test_bot' } : [] }));
  }).listen(0);
  await new Promise((done) => { server.once('listening', done); });
  process.env.FEDO_TELEGRAM_API = `http://127.0.0.1:${server.address().port}`;
  const state = (fedo) => fedo.page.evaluate(() => window.api.tgState());
  let fedo;
  try {
    fedo = await Fedo.start({ files: { 'a.md': 'text\n' } });
    await fedo.app.evaluate(({ clipboard }, text) => clipboard.writeText(`Use this token: ${text}`), token);
    assert.deepEqual(await fedo.page.evaluate(() => window.api.tgTokenPaste()), { ok: true });
    assert.deepEqual(asked, [`/bot${token}/getMe`]);
    await fedo.app.evaluate(({ clipboard }) => clipboard.writeText('no token here'));
    assert.deepEqual(await fedo.page.evaluate(() => window.api.tgTokenPaste()), { ok: false, error: 'token' });
    await fedo.closeWindow();
    fedo = await Fedo.start({ folder: fedo.dir, profile: fedo.profile });
    assert.equal((await state(fedo)).bot, 'test_bot');
    assert.deepEqual(fedo.errors, []);
  } finally {
    delete process.env.FEDO_TELEGRAM_API;
    await fedo?.quit();
    server.closeAllConnections();
    server.close();
  }
});

test('the key of an AI service is still known after a restart (#130)', async () => {
  const fedo = await Fedo.start({ files: { 'a.md': 'text\n' } });
  let again;
  try {
    const known = (app) => app.page.evaluate(() => window.api.aiKeyInfo('anthropic'));
    await fedo.page.evaluate(() => window.api.aiKeySet('anthropic', 'sk-test-0123456789'));
    assert.deepEqual(await known(fedo), { has: true, mask: 'sk-t••••••••6789', local: false });
    await fedo.closeWindow();
    again = await Fedo.start({ folder: fedo.dir, profile: fedo.profile });
    assert.deepEqual(await known(again), { has: true, mask: 'sk-t••••••••6789', local: false });
  } finally { await (again ?? fedo).quit(); }
});
