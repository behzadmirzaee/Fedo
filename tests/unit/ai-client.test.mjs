// The assistant's client against a stand-in service on this computer.
import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { refuse, send as stream, startService } from '../helpers/ai-service.mjs';

const { createClient } = createRequire(import.meta.url)('../../electron/ai.js');

let service;
let base;
let asked;
const forget = () => { asked = service.asked = []; };
const answer = (reply) => { service.reply = reply; };
before(async () => { service = await startService(); base = service.base; });
after(() => { service.stop(); });
beforeEach(() => { forget(); });

/** the same client, with the services' own addresses pointing at the stand-in */
const client = () => createClient((url, options) => fetch(url.replace(/^https:\/\/[^/]+\/[^/]+/, base), options));
const CONFIG = { oai: () => ({ provider: 'oai', baseUrl: base, model: 'm' }), anthropic: () => ({ provider: 'anthropic', model: 'm' }), gemini: () => ({ provider: 'gemini', model: 'm' }) };
const run = (provider, using = client(), text = 'hello') => using.run(CONFIG[provider](), 'key', { system: 's', messages: [{ role: 'user', text }] }, () => {}, new AbortController().signal);

const oai = (reason, done = true) => [{ choices: [{ delta: { content: 'part' } }] }, ...(reason ? [{ choices: [{ delta: {}, finish_reason: reason }] }] : []), ...(done ? ['[DONE]'] : [])];
const claude = (reason, stop = true) => [{ type: 'content_block_delta', delta: { type: 'text_delta', text: 'part' } }, ...(reason ? [{ type: 'message_delta', delta: { stop_reason: reason } }] : []), ...(stop ? [{ type: 'message_stop' }] : [])];
const gemini = (reason) => [{ candidates: [{ content: { parts: [{ text: 'part' }] }, ...(reason ? { finishReason: reason } : {}) }] }];

const ENDS = [
  ['oai', 'finished', oai('stop')], ['oai', 'finished, without [DONE]', oai('stop', false)], ['oai', 'only [DONE]', oai(null)],
  ['oai', 'at its limit', oai('length'), 'limit'], ['oai', 'filtered', oai('content_filter'), 'closed'], ['oai', 'closed early', oai(null, false), 'closed'],
  ['anthropic', 'finished', claude('end_turn')], ['anthropic', 'at its limit', claude('max_tokens'), 'limit'], ['anthropic', 'closed early', claude(null, false), 'closed'],
  ['gemini', 'finished', gemini('STOP')], ['gemini', 'at its limit', gemini('MAX_TOKENS'), 'limit'], ['gemini', 'closed early', gemini(null), 'closed'],
];
for (const [provider, what, list, cut] of ENDS) {
  test(`${provider}, ${what}: the answer is ${cut ? `cut (${cut})` : 'whole'} (#124)`, async () => {
    answer((_sent, response) => { stream(response, list); });
    const result = await run(provider);
    assert.deepEqual([result.text, result.cut], ['part', cut]);
  });
}

test('a model that refuses temperature is asked again without it, and only once (#127)', async () => {
  for (const [provider, list] of [['oai', oai('stop')], ['anthropic', claude('end_turn')]]) {
    forget();
    const using = client();
    answer((sent, response) => { if ('temperature' in sent) refuse(response, "Unsupported value: 'temperature' does not support 0.4 with this model."); else stream(response, list); });
    assert.equal((await run(provider, using)).text, 'part');
    assert.equal((await run(provider, using)).text, 'part');
    assert.deepEqual(asked.map((sent) => 'temperature' in sent), [true, false, false], provider);
  }
});

test('other models still get the temperature', async () => {
  answer((_sent, response) => { stream(response, oai('stop')); });
  await run('oai');
  assert.equal(asked[0].temperature, 0.4);
});

test('Claude gets room for a long text, and less when the model allows less (#124, #127)', async () => {
  const using = client();
  answer((sent, response) => {
    if (sent.max_tokens > 8192) refuse(response, `max_tokens: ${sent.max_tokens} > 8192, which is the maximum allowed number of output tokens for m`); else stream(response, claude('end_turn'));
  });
  await run('anthropic', using, 'x'.repeat(20000));
  await run('anthropic', using, 'x'.repeat(20000));
  assert.deepEqual(asked.map((sent) => sent.max_tokens), [22048, 8192, 8192]);
  forget();
  await run('anthropic');
  assert.equal(asked[0].max_tokens, 8192);
});

test('any other refusal is told in the service’s own words', async () => {
  answer((_sent, response) => { refuse(response, 'messages: too many'); });
  await assert.rejects(run('oai'), (error) => error.ai.kind === 'http' && error.ai.message === 'messages: too many');
  assert.equal(asked.length, 1);
});

test('a model that wants max_completion_tokens is not «gone» (#127)', async () => {
  answer((sent, response) => {
    if (sent.model === 'old') { response.end('{}'); return; }
    if (sent.model === 'missing') { refuse(response, 'The model does not exist', 404); return; }
    if ('max_tokens' in sent) { refuse(response, "Unsupported parameter: 'max_tokens' is not supported with this model. Use 'max_completion_tokens' instead."); return; }
    if (sent.model === 'thinks') refuse(response, 'Could not finish the message because max_tokens or model output limit was reached.'); else response.end('{}');
  });
  assert.deepEqual(await client().probeAll(CONFIG.oai(), 'key', ['old', 'new', 'thinks', 'missing']), { old: 'ok', new: 'ok', thinks: 'ok', missing: 'gone' });
});
