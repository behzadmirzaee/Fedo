// Old encodings (#121), line endings and the BOM (#136).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import '../helpers/ts.mjs';

const { readText } = createRequire(import.meta.url)('../../electron/text-file.js');
const { inFormOf } = await import('../../renderer/src/text-form.ts');
const TEXT = 'سلام دنیا، پنجاه % و Hello\n';
/** bytes of a text in Windows-1256 */
export function to1256(text) {
  const decoder = new TextDecoder('windows-1256');
  const codes = new Map(Array.from({ length: 256 }, (_, i) => [decoder.decode(Uint8Array.of(i)), i]));
  return Buffer.from([...text].map((letter) => codes.get(letter) ?? 63));
}
const be = (buffer) => Buffer.from(buffer).swap16();

test('every encoding of a Persian text is read right (#121)', () => {
  const old = 'سلام دنيا، گچ پژ و Hello\n'; // Windows-1256 has the Arabic yeh
  assert.deepEqual(readText(to1256(old)), { content: old, encoding: 'windows-1256' });
  const utf16 = Buffer.from(TEXT, 'utf16le');
  assert.deepEqual(readText(Buffer.concat([Buffer.from([0xff, 0xfe]), utf16])), { content: TEXT, encoding: 'utf-16' });
  assert.deepEqual(readText(Buffer.concat([Buffer.from([0xfe, 0xff]), be(utf16)])), { content: TEXT, encoding: 'utf-16' });
  assert.deepEqual(readText(utf16), { content: TEXT, encoding: 'utf-16' });
  assert.deepEqual(readText(Buffer.from('plain words\n', 'utf16le')), { content: 'plain words\n', encoding: 'utf-16' });
  assert.deepEqual(readText(Buffer.from(TEXT)), { content: TEXT, encoding: 'utf-8' });
  assert.deepEqual(readText(Buffer.from('\uFEFF' + TEXT)), { content: '\uFEFF' + TEXT, encoding: 'utf-8' });
  assert.deepEqual(readText(Buffer.alloc(0)), { content: '', encoding: 'utf-8' });
});
test('a UTF-8 file with a broken letter is not taken for Windows-1256 (#121)', () => {
  const bytes = Buffer.concat([Buffer.from(TEXT.repeat(3)), Buffer.from([0xd8]), Buffer.from('\nend\n')]);
  const { content, encoding } = readText(bytes);
  assert.equal(encoding, 'damaged');
  assert.ok(content.startsWith(TEXT));
});
test('a file that is not text is refused (#121)', () => {
  assert.throws(() => readText(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 13, 0xff, 0xd8, 0, 200, 1, 2, 3])), /ENOTTEXT/);
});
test('line endings and the BOM go back as they were (#136)', () => {
  assert.equal(inFormOf('a\r\nb\r\n', 'a\nb c\n'), 'a\r\nb c\r\n');
  assert.equal(inFormOf('a\nb\n', 'a\r\nb\n'), 'a\nb\n');
  assert.equal(inFormOf('\uFEFFa\r\n', 'a!\n'), '\uFEFFa!\r\n');
  assert.equal(inFormOf('\uFEFFa\n', '\uFEFFa\n'), '\uFEFFa\n');
  assert.equal(inFormOf('', 'a\nb\n'), 'a\nb\n');
  assert.equal(inFormOf('a\r\nb\nc\r\nd\r\n', 'a\nb\n'), 'a\r\nb\r\n');
});
