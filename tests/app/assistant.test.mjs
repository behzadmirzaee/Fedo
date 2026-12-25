// The assistant: answers that stop in the middle never replace a text by themselves.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Fedo, SETTLE, until, wait } from '../helpers/app.mjs';
import { SSE, events, refuse, send, startService } from '../helpers/ai-service.mjs';

const PARAGRAPH = 'one two three four five six seven eight nine ten';

/** the app with a stand-in service that answers with `reply` */
const withService = ({ reply, files = { 'a.md': `${PARAGRAPH}\n\nlast line\n` }, settings = {} }, run) => async () => {
  const service = await startService(reply);
  const fedo = await Fedo.start({ files, settings: { aiProvider: 'oai', aiBaseUrl: service.base, aiOaiModel: 'm', aiNoticeOk: true, ...settings } });
  try { await run(fedo, service); assert.deepEqual(fedo.errors, []); } finally { await fedo.quit(); service.stop(); }
};
const card = (fedo) => fedo.page.locator('.fd-card').last();
const button = (fedo, label) => card(fedo).locator('button', { hasText: label });
const cardSays = (fedo, words) => until(async () => (await card(fedo).innerText().catch(() => '')).includes(words));
/** selects the first paragraph and picks an action from the assistant's menu */
async function onFirstParagraph(fedo, action) {
  await fedo.page.locator('.pane.active .ProseMirror > p').first().click({ clickCount: 3 });
  await fedo.key('Control+j');
  await fedo.page.locator('[role="menuitem"]', { hasText: action }).first().click();
}

test('an answer cut at the limit is marked, does not go in with Enter, and can be continued (#124)', withService({
  reply: (_question, response, number) => { send(response, number === 1 ? events('SHORT one two thr', 'length') : events('three four.')); },
}, async (fedo, service) => {
  await onFirstParagraph(fedo, 'Make shorter');
  assert.ok(await cardSays(fedo, 'This answer is not complete'), await card(fedo).innerText());
  await fedo.key('Enter');
  await wait(300);
  assert.match(await fedo.text(), new RegExp(PARAGRAPH));
  await button(fedo, 'Continue').click();
  assert.ok(await cardSays(fedo, 'SHORT one two three four.'), await card(fedo).innerText());
  assert.doesNotMatch(await card(fedo).innerText(), /not complete/);
  assert.equal(service.asked[1].messages.at(-2).content, 'SHORT one two');
  await button(fedo, 'Accept').click();
  assert.ok(await until(async () => (await fedo.text()).startsWith('SHORT one two three four.')), await fedo.text());
}));

test('a cut answer can still be accepted by hand (#124)', withService({ reply: (_question, response) => { send(response, events('SHORT text', 'length')); } }, async (fedo) => {
  await onFirstParagraph(fedo, 'Make shorter');
  assert.ok(await cardSays(fedo, 'not complete'));
  await button(fedo, 'Accept').click();
  assert.ok(await until(async () => (await fedo.text()) === 'SHORT text\nlast line'), await fedo.text());
}));

test('without a preview a whole answer goes in, a cut one waits (#124)', withService({
  settings: { aiPreview: false }, reply: (_question, response, number) => { send(response, events(`ANSWER ${number} text`, number === 1 ? 'length' : 'stop')); },
}, async (fedo) => {
  await onFirstParagraph(fedo, 'Make shorter');
  assert.ok(await cardSays(fedo, 'not complete'));
  await wait(SETTLE);
  assert.match(await fedo.text(), new RegExp(PARAGRAPH));
  await button(fedo, 'Reject').click();
  await onFirstParagraph(fedo, 'Make shorter');
  assert.ok(await until(async () => (await fedo.text()) === 'ANSWER 2 text\nlast line'), await fedo.text());
}));

test('a whole answer goes in with Enter as before', withService({ reply: (_question, response) => { send(response, events('SHORT text')); } }, async (fedo) => {
  await onFirstParagraph(fedo, 'Make shorter');
  assert.ok(await cardSays(fedo, 'SHORT text'));
  await until(() => button(fedo, 'Accept').count());
  await fedo.key('Enter');
  assert.ok(await until(async () => (await fedo.text()) === 'SHORT text\nlast line'), await fedo.text());
}));

test('stopping while the rest is on its way keeps what was there (#124)', withService({
  reply: (_question, response, number) => { if (number === 1) send(response, events('SHORT one two thr', 'length')); /* the second one never answers */ },
}, async (fedo) => {
  await onFirstParagraph(fedo, 'Make shorter');
  assert.ok(await cardSays(fedo, 'not complete'));
  await button(fedo, 'Continue').click();
  await button(fedo, 'Stop').click();
  assert.ok(await cardSays(fedo, 'not complete'));
  assert.match(await card(fedo).innerText(), /SHORT one two thr/);
}));

test('the service’s own refusal is shown, not «could not connect» (#127)', withService({ reply: (_question, response) => { refuse(response, 'messages: something is wrong'); } }, async (fedo) => {
  await onFirstParagraph(fedo, 'Make shorter');
  assert.ok(await cardSays(fedo, 'messages: something is wrong'), await card(fedo).innerText());
  assert.doesNotMatch(await card(fedo).innerText(), /Could not connect/);
}));

/** opens the assistant's menu for the whole document and picks from it */
async function onDocument(fedo, action) {
  await fedo.key('Control+Shift+j');
  await fedo.page.locator('[role="menuitem"]', { hasText: action }).first().click();
}

test('a part of a document that comes back cut is continued before it is offered (#124)', withService({
  reply: (_question, response, number) => { send(response, number === 1 ? events('ONE two three fo', 'length') : events('four.\n\nLAST line')); },
}, async (fedo, service) => {
  await onDocument(fedo, 'Clean up');
  assert.ok(await until(async () => (await fedo.html()).includes('LAST')), await fedo.html());
  assert.equal(service.asked.length, 2);
  assert.match(await fedo.html(), /ONE[^]*four\./);
}));

test('a document whose answer never ends says so and changes nothing (#124)', withService({ reply: (_question, response) => { send(response, events('and more ', 'length')); } }, async (fedo, service) => {
  await onDocument(fedo, 'Clean up');
  assert.ok(await until(async () => (await fedo.toasts()).join().includes('not complete')), (await fedo.toasts()).join());
  assert.ok(service.asked.length <= 5);
  assert.equal(await fedo.text(), `${PARAGRAPH}\nlast line`);
}));

test('an output in a new tab is continued too (#124)', withService({
  reply: (_question, response, number) => { send(response, number === 1 ? events('# Title\n\nfirst ha', 'length') : events('half and the end')); },
}, async (fedo) => {
  await onDocument(fedo, 'Developer doc');
  assert.ok(await until(async () => (await fedo.text()).includes('first half and the end')), await fedo.text());
}));

test('an explanation that is cut can be continued (#124)', withService({
  reply: (_question, response, number) => { send(response, number === 1 ? events('It means on', 'length') : events('one thing.')); },
}, async (fedo) => {
  await onFirstParagraph(fedo, 'Explain');
  await card(fedo).locator('.fd-sub button, .fd-sub [role="menuitem"]').last().click({ timeout: 2000 }).catch(() => {});
  assert.ok(await cardSays(fedo, 'not complete'), await card(fedo).innerText());
  await button(fedo, 'Continue').click();
  assert.ok(await cardSays(fedo, 'It means one thing.'), await card(fedo).innerText());
  assert.doesNotMatch(await card(fedo).innerText(), /not complete/);
}));

/** a service that sends its answer in many small pieces; `open` counts the answers still on their way */
function slowly(pieces) {
  const service = { sent: 0, stopped: 0 };
  service.reply = (_question, response) => {
    response.writeHead(200, SSE);
    let i = 0;
    const timer = setInterval(() => {
      if (i++ === pieces) { response.write('data: [DONE]\n\n'); response.end(); clearInterval(timer); return; }
      service.sent++;
      response.write(`data: ${JSON.stringify({ choices: [{ delta: { content: `word${i} ` } }] })}\n\n`);
    }, 60);
    response.on('close', () => { clearInterval(timer); if (i <= pieces) service.stopped++; });
  };
  return service;
}
for (const [what, action] of [['a new document', 'Developer doc'], ['suggestions in the document', 'Clean up']]) {
  const slow = slowly(60);
  test(`closing the tab ends the request behind ${what} (#154)`, withService({ reply: slow.reply, files: { 'b.md': 'b\n', 'a.md': `${PARAGRAPH}\n` } }, async (fedo) => {
    await fedo.open('a.md');
    const before = (await fedo.tabs()).length;
    await onDocument(fedo, action);
    await until(() => slow.sent > 8);
    if (action === 'Developer doc') assert.equal((await fedo.tabs()).length, before + 1);
    await fedo.key('Control+w');
    assert.ok(await until(() => slow.stopped === 1, Boolean, 3000));
    const { sent } = slow;
    await wait(800);
    assert.equal(slow.sent, sent);
  }));
}
test('going to another tab does not end it (#154)', async () => {
  const slow = slowly(25);
  await withService({ reply: slow.reply, files: { 'b.md': 'b\n', 'a.md': `${PARAGRAPH}\n` } }, async (fedo) => {
    await fedo.open('a.md');
    await onDocument(fedo, 'Developer doc');
    await until(() => slow.sent > 5);
    await fedo.open('b.md');
    assert.ok(await until(() => slow.sent === 25));
    assert.equal(slow.stopped, 0);
  })();
});
