// A picture pasted before the document has a file goes beside it on saving (#149).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { SETTLE, until, wait, withFedo } from '../helpers/app.mjs';
import { picture } from '../helpers/picture.mjs';

const saveAs = (fedo, name) => fedo.app.evaluate(({ dialog }, path) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath: path }); }, fedo.path(name));
async function paste(fedo, colour) {
  await fedo.page.evaluate(([bytes, name]) => {
    const data = new DataTransfer();
    data.items.add(new File([new Uint8Array(bytes)], name, { type: 'image/png' }));
    document.querySelector('.pane.active .ProseMirror').dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
  }, [[...picture(300, 200, colour)], 'shot.png']);
  await wait(500);
}
const shown = (fedo, n) => until(() => fedo.page.evaluate(() => [...document.querySelectorAll('.pane.active .ProseMirror img')].filter((img) => img.src).map((img) => img.naturalWidth)), (list) => list.length === n && list.every((width) => width === 300), 4000);
async function saveNew(fedo, name) {
  await saveAs(fedo, name);
  await fedo.key('Control+s');
  await fedo.page.locator('.save-modal .sv-link').first().click();
  await until(async () => (await fedo.tabs()).some((tab) => tab.active && tab.name === name.split('/').pop() && !tab.dirty));
  await wait(SETTLE);
}

test('the pictures of a new document go to assets/ and stay shown (#149)', withFedo({ files: { 'docs/x.txt': '' }, open: [] }, async (fedo) => {
  if (!(await fedo.tabs()).length) await fedo.key('Control+t');
  await fedo.page.locator('.pane.active .ProseMirror').click();
  await fedo.type('first line');
  await fedo.key('Enter');
  await paste(fedo, [200, 40, 40]);
  await paste(fedo, [40, 200, 40]);
  await fedo.page.locator('.pane.active .ProseMirror > p').first().click();
  await fedo.key('End');
  await wait(SETTLE);
  await saveNew(fedo, 'docs/new.md');
  const md = fedo.read('docs/new.md');
  assert.doesNotMatch(md, /file:/);
  const addresses = [...md.matchAll(/!\[[^\]]*\]\(([^)]+)\)/g)].map((match) => match[1]);
  assert.equal(addresses.length, 2, md);
  for (const address of addresses) assert.ok(address.startsWith('assets/') && existsSync(fedo.path(`docs/${address}`)), address);
  assert.deepEqual(await shown(fedo, 2), [300, 300]);
  // the caret is where it was, the document counts as saved, and undo does not bring the old addresses back
  await fedo.page.evaluate(() => { document.querySelector('.pane.active .ProseMirror').focus(); });
  await fedo.type(' more');
  await wait(SETTLE);
  assert.match(await fedo.text(), /^first line more/);
  await fedo.save();
  assert.equal(fedo.read('docs/new.md'), md.replace('first line', 'first line more'));
  assert.equal(readdirSync(fedo.path('docs/assets')).length, 2);
  // Fedo's own copy is still there for drafts and versions
  assert.equal(readdirSync(join(fedo.profile, 'images')).length, 2);
  assert.deepEqual(fedo.errors, []);
}));

test('an old document with such an address is mended the next time it is saved; other whole addresses stay (#149)', withFedo({ files: { 'anchor.md': 'anchor\n', 'far/other.png': picture() } }, async (fedo) => {
  mkdirSync(join(fedo.profile, 'images'), { recursive: true });
  writeFileSync(join(fedo.profile, 'images', 'old.png'), picture());
  const own = pathToFileURL(join(fedo.profile, 'images', 'old.png')).href;
  const other = pathToFileURL(fedo.path('far/other.png')).href;
  fedo.write('a.md', `text\n\n![](${own})\n\n![](${other})\n`);
  await fedo.open('a.md');
  await fedo.page.locator('.pane.active .ProseMirror > p').first().click();
  await fedo.key('End');
  await fedo.type('!');
  await wait(SETTLE);
  await fedo.save();
  assert.equal(fedo.read('a.md'), `text!\n\n![](assets/old.png)\n\n![](${other})\n`);
  await wait(SETTLE);
  assert.equal((await fedo.tabs()).find((tab) => tab.active).dirty, false);
}));

test('a picture that cannot be copied is told, and the document is saved (#149)', withFedo({ files: { 'anchor.md': 'anchor\n' } }, async (fedo) => {
  const own = pathToFileURL(join(fedo.profile, 'images', 'gone.png')).href;
  fedo.write('a.md', `text\n\n![](${own})\n`);
  await fedo.open('a.md');
  await fedo.page.locator('.pane.active .ProseMirror > p').first().click();
  await fedo.key('End');
  await fedo.type('!');
  await wait(SETTLE);
  await fedo.save();
  assert.equal(fedo.read('a.md'), `text!\n\n![](${own})\n`);
  assert.ok(await until(async () => (await fedo.toasts()).some((toast) => /picture/i.test(toast))));
}));

test('pictures pasted one after the other, or together, are all there, and typing goes on under them', withFedo({ files: { 'a.md': 'one\n\nlast\n' } }, async (fedo) => {
  const count = () => fedo.read('a.md').match(/!\[/g)?.length ?? 0;
  await fedo.caretInFirst();
  await fedo.key('Enter');
  await paste(fedo, [200, 40, 40]);
  await paste(fedo, [40, 200, 40]);
  await fedo.save();
  assert.equal(count(), 2, fedo.read('a.md'));
  await fedo.page.locator('.pane.active .ProseMirror > p').last().click();
  await fedo.key('End');
  await fedo.key('Enter');
  await fedo.page.evaluate((pictures) => {
    const data = new DataTransfer();
    for (const [i, bytes] of pictures.entries()) data.items.add(new File([new Uint8Array(bytes)], `p${i}.png`, { type: 'image/png' }));
    document.querySelector('.pane.active .ProseMirror').dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
  }, [[...picture(300, 200, [1, 2, 3])], [...picture(300, 200, [4, 5, 6])], [...picture(300, 200, [7, 8, 9])]]);
  await wait(900);
  await fedo.type('under them');
  await wait(SETTLE);
  await fedo.save();
  assert.equal(count(), 5, fedo.read('a.md'));
  assert.match(fedo.read('a.md'), /p0-[^]*p1-[^]*p2-[^]*\n\nunder them\n$/);
}));
