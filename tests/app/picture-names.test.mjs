// Pictures whose names hold %, brackets and the like.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Fedo, SETTLE, until, wait, withFedo } from '../helpers/app.mjs';
import { picture } from '../helpers/picture.mjs';

const widths = (fedo) => fedo.page.evaluate(() => [...document.querySelectorAll('.pane.active .ProseMirror img')].filter((img) => img.src).map((img) => img.naturalWidth));
const shown = (fedo, n) => until(() => widths(fedo), (list) => list.length === n && list.every((width) => width === 300), 4000);

test('a document opens whatever the address of its picture is (#123)', withFedo({ files: { 'anchor.md': 'anchor\n' } }, async (fedo) => {
  for (const address of ['100%.png', '50%-off.png', 'x%zz.png', '<تخفیف 50%.png>', 'a%20b.png', '50%25.png', '%D8%B3.png']) {
    fedo.write('a.md', `text\n\n![](${address})\n\nend\n`);
    await fedo.open('a.md');
    assert.match(await fedo.text(), /^text\n[^]*end$/, address);
    await fedo.key('Control+w');
    await until(async () => (await fedo.tabs()).length === 1);
  }
  assert.deepEqual(fedo.errors, []);
}));

test('starting again with such a document open brings every tab back (#123)', async () => {
  const files = { '1.md': 'one\n', '2.md': 'two\n', '3.md': 'three\n\n![](100%.png)\n', '4.md': 'four\n' };
  const fedo = await Fedo.start({ files });
  await wait(600);
  await fedo.closeWindow();
  const again = await Fedo.start({ folder: fedo.dir, profile: fedo.profile });
  try {
    await wait(600);
    assert.deepEqual((await again.tabs()).map((tab) => tab.name), Object.keys(files));
  } finally { await again.quit(); }
});

const NAMES = ['ok.png', '100%.png', 'تخفیف 50%.png', 'my%20photo.png', 'a)b.png', 'a (1).png', 'a#b.png', 'عکس من.png', 'a&b.png', 'a[1].png'];
test('a picture chosen with the file window is shown, and still is after opening again (#123, #156)', withFedo({ files: { 'anchor.md': 'anchor\n' } }, async (fedo) => {
  for (const [i, name] of NAMES.entries()) {
    fedo.write(name, picture());
    fedo.write(`${i}.md`, 'text\n');
    await fedo.open(`${i}.md`);
    await fedo.app.evaluate(({ dialog }, path) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path] }); }, fedo.path(name));
    await fedo.page.locator('.pane.active .ProseMirror > p').first().click({ button: 'right' });
    await fedo.page.getByText('Insert', { exact: true }).last().hover();
    await fedo.page.getByText('Image', { exact: true }).last().click();
    assert.deepEqual(await shown(fedo, 1), [300], `${name}: just inserted`);
    await wait(SETTLE);
    await fedo.save();
    await fedo.reopen(`${i}.md`);
    assert.deepEqual(await shown(fedo, 1), [300], `${name}: opened again, ${fedo.read(`${i}.md`)}`);
  }
}));

test('old addresses with # are still shown', withFedo({ files: { 'a#b.png': picture(), 'a.md': '![](a#b.png)\n' }, open: ['a.md'] }, async (fedo) => {
  assert.deepEqual(await shown(fedo, 1), [300]);
}));

test('«save as» in another folder takes pictures with brackets and % in their names along', withFedo({
  files: { 'a.md': '![](assets/a%20\\(1\\).png)\n\n![](assets/50%25.png)\n', 'assets/a (1).png': picture(), 'assets/50%.png': picture(), 'other/x.txt': '' }, open: ['a.md'],
}, async (fedo) => {
  await fedo.app.evaluate(({ dialog }, path) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath: path }); }, fedo.path('other/b.md'));
  await fedo.key('Control+Shift+s');
  await fedo.page.locator('.save-modal .sv-link').first().click();
  await until(async () => (await fedo.tabs())[0].name === 'b.md');
  assert.deepEqual(await shown(fedo, 2), [300, 300]);
  assert.deepEqual(await fedo.toasts().then((list) => list.filter((toast) => /image/i.test(toast))), []);
  assert.equal(fedo.read('other/assets/a (1).png').length > 0 && fedo.read('other/assets/50%.png').length > 0, true);
}));
