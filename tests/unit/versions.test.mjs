// Which version is newer, with the beta versions in between.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const { isBeta, isNewer, newestRelease } = createRequire(import.meta.url)('../../electron/versions.js');

test('versions go from stable to beta to the next stable', () => {
  const inOrder = ['3.7.1', '3.8.0-beta.1', '3.8.0-beta.2', '3.8.0-beta.10', '3.8.0', '3.8.1-beta.1', '3.10.0'];
  inOrder.forEach((version, i) => inOrder.forEach((other, j) => assert.equal(isNewer(`v${version}`, other), i > j, `${version} > ${other}`)));
});
test('only a version with a suffix is a beta', () => {
  assert.equal(isBeta('3.8.0-beta.1'), true);
  assert.equal(isBeta('3.8.0'), false);
});
test('the newest release counts, wherever it is in the list, and drafts do not', () => {
  const list = [{ tag_name: 'v3.7.2' }, { tag_name: 'v3.9.0', draft: true }, { tag_name: 'v3.8.0-beta.2' }, { tag_name: 'v3.8.0-beta.1' }];
  assert.equal(newestRelease(list).tag_name, 'v3.8.0-beta.2');
  assert.equal(newestRelease([]), null);
});
