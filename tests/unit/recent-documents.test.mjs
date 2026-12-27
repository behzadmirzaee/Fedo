import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../helpers/ts.mjs';

const { placeOf, recentAddress, recentRowsOf, withRecent } = await import('../../renderer/src/recent-documents.ts');
const { RECENT_MAX } = await import('../../renderer/src/default-settings.ts');

const inTelegram = { path: 'telegram:x', time: 5, name: 'Old name.md' };
const known = { id: 'x', path: '/profile/telegram-docs/x.md', name: 'Doc.md', draft: true, kept: true, sent: true };
const left = { id: 'd', name: 'Doc', path: null, telegramId: 'x', fromTelegram: true, closedAt: 9 };

test('a document in Telegram alone has a row of its own, in the order of time (#189)', () => {
  const rows = recentRowsOf([{ path: 'a.md', time: 7 }, inTelegram, { path: 'b.md', time: 1 }], [], [known]);
  assert.deepEqual(rows.map(recentAddress), ['a.md', 'telegram:x', 'b.md']);
  assert.deepEqual(rows[1].telegram, { id: 'x', name: 'Doc.md' });
  assert.equal(rows[1].path, null);
});

test('it keeps its row and its name when Telegram knows nothing of it any more (#189)', () => {
  assert.deepEqual(recentRowsOf([inTelegram], [], [])[0].telegram, { id: 'x', name: 'Old name.md' });
});

test('its unsaved text is in the same row; a draft that is only sent along is not (#189)', () => {
  assert.deepEqual(recentRowsOf([inTelegram], [left], [known]).map((row) => row.left), [left]);
  assert.equal(recentRowsOf([inTelegram], [{ ...left, fromTelegram: false }], [known]).length, 2);
});

test('a document that got a file since is listed once, as that file (#189)', () => {
  const saved = { ...known, path: 'C:\\Docs\\Doc.md', draft: false, kept: false };
  assert.deepEqual(recentRowsOf([{ path: 'c:/docs/doc.md', time: 8 }, inTelegram], [], [saved]).map(recentAddress), ['c:/docs/doc.md']);
});

test('the newest comes first, once, without the address it had before (#189)', () => {
  const list = withRecent([inTelegram, { path: 'a.md', time: 1 }, { path: 'b.md', time: 0 }], { path: 'A.md', time: 6 }, 'telegram:x');
  assert.deepEqual(list, [{ path: 'A.md', time: 6 }, { path: 'b.md', time: 0 }]);
  const full = Array.from({ length: RECENT_MAX }, (_, i) => ({ path: `${i}.md`, time: 0 }));
  assert.equal(withRecent(full, inTelegram).length, RECENT_MAX);
});

test('a row says where its document is, also without a connection (#189)', () => {
  const row = { path: null, time: 1, telegram: { id: 'x', name: 'Doc.md' } };
  assert.equal(placeOf(row, [known]), 'telegram.open.onlyThere');
  assert.equal(placeOf(row, []), 'telegram.open.onlyThere');
  assert.equal(placeOf(row, [{ ...known, sent: false, sentAt: 0 }]), 'recent.onlyInFedo', 'still waiting for its first upload');
  assert.equal(placeOf(row, [{ ...known, sent: false, sentAt: 3 }]), 'recent.inBoth', 'disconnected');
  assert.equal(placeOf({ ...row, left }, [known]), 'recent.inBoth');
});
