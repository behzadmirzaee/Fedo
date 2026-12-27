// What an earlier Fedo locked with the methods that Electron 46 no longer has still opens (#163).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Fedo, until } from '../helpers/app.mjs';
import { startServer, tokenOf } from '../helpers/telegram.mjs';

const OPENAI = { provider: 'oai', baseUrl: 'https://service.example/v1' };

/** locks each text the way Fedo did until 3.8.0-beta.9 */
const lockOldWay = (fedo, texts) => fedo.app.evaluate(({ safeStorage }, list) => {
  safeStorage.setUsePlainTextEncryption(true); // Linux without a key store
  return list.map((text) => ({ enc: true, v: safeStorage.encryptString(text).toString('base64') }));
}, texts);

test('keys and the bot of an earlier version stay after the update (#163)', async () => {
  const telegram = await startServer();
  process.env.FEDO_TELEGRAM_API = telegram.url;
  let fedo = await Fedo.start({ files: { 'a.md': 'text\n' } });
  try {
    const [gemini, anthropic, oai, token] = await lockOldWay(fedo, ['gemini-key-1111', 'claude-key-2222', 'openai-key-3333', tokenOf(7)]);
    await fedo.quit({ keep: true });
    const keys = { gemini, anthropic, 'oai:service.example': oai };
    fedo.write('profile/ai-keys.json', JSON.stringify(keys));
    fedo.write('profile/telegram.json', JSON.stringify({
      enabled: true, scope: 'mine', token, bot: { id: 7, username: 'fedo_bot' }, owner: { chatId: 42, name: 'Someone' },
      files: { one: { path: fedo.path('a.md'), on: true, pending: 1 } },
    }));
    fedo = await Fedo.start({ folder: fedo.dir, profile: fedo.profile });
    const masks = await fedo.page.evaluate((services) => Promise.all(services.map(async (service) => (await window.api.aiKeyInfo(service)).mask)), ['gemini', 'anthropic', OPENAI]);
    assert.deepEqual(masks, ['gemi••••••••1111', 'clau••••••••2222', 'open••••••••3333']);
    assert.deepEqual(JSON.parse(readFileSync(join(fedo.profile, 'ai-keys.json'), 'utf8')), keys);
    // what was waiting goes by itself: the token opened too
    await until(() => telegram.uploads.length);
    assert.deepEqual(telegram.uploads, [{ bot: 7, method: 'sendDocument' }]);
  } finally {
    await fedo.quit();
    telegram.stop();
    delete process.env.FEDO_TELEGRAM_API;
  }
});
