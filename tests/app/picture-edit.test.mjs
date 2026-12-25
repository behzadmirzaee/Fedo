// Editing a picture changes the one that was opened, also when the same picture is in the document several times (#148).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SETTLE, until, wait, withFedo } from '../helpers/app.mjs';
import { picture } from '../helpers/picture.mjs';

const pictures = (fedo) => fedo.page.locator('.pane.active .ProseMirror img:visible');
async function openEditor(fedo, n) {
  await until(async () => (await pictures(fedo).count()) > n);
  await wait(400);
  await pictures(fedo).nth(n).dblclick();
  await fedo.page.locator('.ie-cv').waitFor({ timeout: 8000 });
  await wait(300);
}
async function change(fedo) {
  const box = await fedo.page.locator('.ie-cv').boundingBox();
  await fedo.page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.3);
  await fedo.page.mouse.down();
  await fedo.page.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.6, { steps: 6 });
  await fedo.page.mouse.up();
  await fedo.key('Control+Enter');
  await fedo.page.locator('.ie-cv').waitFor({ state: 'detached', timeout: 8000 });
  await wait(SETTLE);
}

for (const [what, before, n, after] of [
  ['the second of two', 'one\n\n![](p.png)\n\ntwo\n\n![](p.png)\n', 1, 'one\n\n![](p.png)\n\ntwo\n\n![](p-edited.png)\n'],
  ['the third of three', '![](p.png)\n\n![](p.png)\n\n![](p.png)\n\nend\n', 2, '![](p.png)\n\n![](p.png)\n\n![](p-edited.png)\n\nend\n'],
  ['the first of two', '![](p.png)\n\n![](p.png)\n\nend\n', 0, '![](p-edited.png)\n\n![](p.png)\n\nend\n'],
  ['one of two different ones', '![](q.png)\n\n![](p.png)\n\nend\n', 1, '![](q.png)\n\n![](p-edited.png)\n\nend\n'],
]) {
  test(`editing ${what} (#148)`, withFedo({ files: { 'a.md': before, 'p.png': picture(), 'q.png': picture(200, 100) }, open: ['a.md'] }, async (fedo) => {
    const original = fedo.read('p.png');
    await openEditor(fedo, n);
    await change(fedo);
    await fedo.save();
    assert.equal(fedo.read('a.md'), after);
    assert.equal(fedo.read('p.png'), original);
    await fedo.page.locator('.toast button', { hasText: 'Undo' }).first().click();
    await wait(SETTLE);
    await fedo.save();
    assert.equal(fedo.read('a.md'), before);
  }));
}

test('the right one also when the document grew while it was open (#148)', withFedo({ files: { 'a.md': '![](p.png)\n\n![](p.png)\n\nend\n', 'p.png': picture() }, open: ['a.md'] }, async (fedo) => {
  await openEditor(fedo, 1);
  fedo.write('a.md', 'a new long first paragraph that was written by another program\n\n![](p.png)\n\n![](p.png)\n\nend\n');
  await wait(1800);
  await change(fedo);
  await fedo.save();
  assert.equal(fedo.read('a.md'), 'a new long first paragraph that was written by another program\n\n![](p.png)\n\n![](p-edited.png)\n\nend\n');
}));
