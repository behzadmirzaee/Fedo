// Old Persian files open readable and are not destroyed by saving (#121); line endings and the BOM stay (#136).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Fedo, SETTLE, until, wait, withFedo } from '../helpers/app.mjs';

const letters = new Map(Array.from({ length: 256 }, (_, i) => [new TextDecoder('windows-1256').decode(Uint8Array.of(i)), i]));
const to1256 = (text) => Buffer.from([...text].map((letter) => letters.get(letter)));
const OLD = 'سلام دنيا\n';
const FILES = {
  'old.txt': to1256(OLD), 'old.md': to1256(OLD),
  'le.txt': Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(OLD, 'utf16le')]),
  'be.txt': Buffer.concat([Buffer.from([0xfe, 0xff]), Buffer.from(OLD, 'utf16le').swap16()]),
};
for (const [name, bytes] of Object.entries(FILES)) {
  test(`${name} (#121)`, withFedo({ files: { [name]: bytes } }, async (fedo) => {
    assert.equal(await fedo.text(), OLD.trim());
    assert.ok(await until(async () => (await fedo.toasts()).some((toast) => /UTF-8/.test(toast))));
    assert.deepEqual(readFileSync(fedo.path(name)), Buffer.from(bytes)); // opening changes nothing
    await fedo.save();
    assert.equal(fedo.read(name), OLD);
    await fedo.caretInFirst();
    await fedo.type('!');
    await wait(SETTLE);
    await fedo.save();
    assert.equal(fedo.read(name), 'سلام دنيا!\n');
  }));
}
test('UTF-8 stays byte for byte, without a word about it', withFedo({ files: { 'a.md': '\uFEFF# سلام\r\n\r\nدنیا\r\n', 'b.md': 'سلام\n' } }, async (fedo) => {
  assert.ok(!(await fedo.toasts()).some((toast) => /UTF-8/.test(toast)));
  for (const name of ['a.md', 'b.md']) {
    const before = fedo.read(name);
    await fedo.open(name);
    await fedo.save();
    assert.equal(fedo.read(name), before);
  }
}));
test('a picture named .txt does not open and stays whole (#121)', withFedo({ files: { 'a.md': 'text\n', 'x.txt': Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 13, 0xff, 0xd8, 0, 200, 1, 2, 3]) }, open: ['a.md', 'x.txt'] }, async (fedo) => {
  assert.ok(await until(async () => (await fedo.toasts()).some((toast) => /text file/.test(toast))), (await fedo.toasts()).join());
  assert.deepEqual((await fedo.tabs()).map((tab) => tab.name), ['a.md']);
}));

test('a file with Windows line endings and a BOM keeps them after an edit (#136)', withFedo({ files: { 'a.md': '\uFEFFone\r\n\r\ntwo\r\n' } }, async (fedo) => {
  await fedo.caretInFirst();
  await fedo.type('!');
  await wait(SETTLE);
  await fedo.save();
  assert.equal(fedo.read('a.md'), '\uFEFFone!\r\n\r\ntwo\r\n');
  assert.equal((await fedo.tabs())[0].dirty, false);
  // written again by another program with the same text: nothing to ask, nothing to reload
  fedo.write('a.md', '\uFEFFone!\r\n\r\ntwo\r\n');
  await wait(1500);
  assert.equal(await fedo.dialog(), null);
  assert.deepEqual((await fedo.toasts()).filter((toast) => /updated/i.test(toast)), []);
}));
test('unsaved changes to such a file come back without a question (#136)', async () => {
  const fedo = await Fedo.start({ files: { 'a.md': 'one\r\n\r\ntwo\r\n' } });
  let again;
  try {
    await fedo.caretInFirst();
    await fedo.type(' a');
    await wait(SETTLE);
    await fedo.save();
    await fedo.type(' b');
    await wait(1200);
    await fedo.closeWindow();
    again = await Fedo.start({ folder: fedo.dir, profile: fedo.profile });
    await wait(900);
    assert.match(await again.text(), /^one a b/);
    assert.equal(await again.dialog(), null);
    await again.save();
    assert.equal(again.read('a.md'), 'one a b\r\n\r\ntwo\r\n');
  } finally { await (again ?? fedo).quit(); }
});
