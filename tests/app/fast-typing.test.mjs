// Letters typed faster than the page is drawn stay in order, also right after Enter in a list.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SETTLE, wait, withFedo } from '../helpers/app.mjs';

test('nothing typed right after Enter goes to another place', withFedo({ files: { 'a.md': 'first\n' } }, async (fedo) => {
  for (let round = 0; round < 8; round++) {
    await fedo.key('Control+t');
    await wait(SETTLE);
    await fedo.page.locator('.pane.active .ProseMirror').click();
    await fedo.type('# Title');
    await fedo.key('Enter');
    await fedo.type('- one');
    for (const word of ['two', 'three']) { await fedo.key('Enter'); await fedo.type(word); }
    await fedo.key('Enter');
    await fedo.key('Enter');
    await fedo.type('1. four');
    await fedo.key('Enter');
    await fedo.type('five');
    await wait(SETTLE);
    assert.equal((await fedo.text()).replace(/\s+/g, ' '), 'Title one two three 1. four 2. five');
    await fedo.key('Control+w');
    await wait(120);
  }
}));
