import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../helpers/ts.mjs';

const { addressOf, decodeAddress, pictureAddresses, plainAddress } = await import('../../renderer/src/local-address.ts');

test('a % that is no code stays (#123)', () => {
  for (const name of ['100%.png', '50%-off.png', 'تخفیف 50%.png', 'x%zz.png', '%.png', '%E0%A4%A']) assert.equal(decodeAddress(name), name);
  assert.equal(decodeAddress('a%20b.png'), 'a b.png');
  assert.equal(decodeAddress('a%20100%.png'), 'a 100%.png');
  assert.equal(decodeAddress('%D8%B3.png'), 'س.png');
});

test('any file name comes back from its address (#156)', () => {
  for (const name of ['my%20photo.png', 'a)b.png', 'a (1).png', 'a#b.png', 'a?b.png', '100%.png', 'عکس من.png', 'a&amp;b.png', 'a&b.png', 'a<b>.png', "it's.png", 'a_b*c.png']) {
    const address = addressOf(`assets/${name}`);
    assert.equal(decodeAddress(address), `assets/${name}`);
    assert.doesNotMatch(address, /[\s()<>#?]/);
  }
  assert.equal(addressOf('عکس.png'), 'عکس.png');
});

test('pictures are found with brackets in their names, escapes and signs', () => {
  const md = '![](a%20\\(1\\).png) ![متن](<b c.png>) ![x](c.png "عنوان") <img src="d.png"> ![](a%20\\(1\\).png) [link](e.png)';
  assert.deepEqual(pictureAddresses(md).map(plainAddress), ['a%20(1).png', 'b c.png', 'c.png', 'd.png']);
});
