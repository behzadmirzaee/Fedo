import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../helpers/ts.mjs';

const { linkAddress, webAddressOf } = await import('../../renderer/src/web-address.ts');

test('a site or an email typed by hand gets its beginning (#155)', () => {
  for (const [typed, address] of [
    ['example.com', 'https://example.com'], ['example.com/page', 'https://example.com/page'], ['ferestaa.co', 'https://ferestaa.co'],
    ['site.ir/page.html?a=1#b', 'https://site.ir/page.html?a=1#b'], ['www.example.com', 'https://www.example.com'], ['localhost.dev:8080/x', 'https://localhost.dev:8080/x'],
    ['info@example.com', 'mailto:info@example.com'], [' https://a.com ', 'https://a.com'], ['https://https://a.com', 'https://a.com'], ['https://#title', '#title'],
  ]) assert.equal(linkAddress(typed), address, typed);
});
test('files and whole addresses stay as they are (#155)', () => {
  for (const typed of ['note.md', 'گزارش.pdf', 'folder/file', 'folder/a.png', './a.txt', '../b', '#title', 'https://a.com', 'mailto:a@b.co', 'C:/x.pdf', '//server/x', 'main.rs', 'tel:123', 'v1.2.3', 'word'])
    assert.equal(linkAddress(typed), typed, typed);
});
test('an address that was never written is none (#155)', () => {
  for (const typed of ['', '  ', 'https://', 'http://', 'https:', 'mailto:']) assert.equal(linkAddress(typed), '', typed);
  assert.equal(webAddressOf('note.md'), null);
});
