// When opening the updates page looks for a new version.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../helpers/ts.mjs';

const { checksOnOpen } = await import('../../renderer/src/update-check.ts');

const NOW = 1_800_000_000_000;
const opened = (state) => checksOnOpen({ current: '3.8.0', ...state }, NOW);

test('the updates page looks for a new version when its answer is old or missing (#206)', () => {
  assert.equal(opened({ status: 'idle', checkedAt: 0 }), true);
  assert.equal(opened({ status: 'none', checkedAt: NOW - 60_000 }), true);
  assert.equal(opened({ status: 'available', checkedAt: NOW - 3_600_000 }), true);
});

test('it does not ask again within a minute, unless the check failed (#206)', () => {
  assert.equal(opened({ status: 'none', checkedAt: NOW - 59_000 }), false);
  assert.equal(opened({ status: 'available', checkedAt: NOW - 1000 }), false);
  assert.equal(opened({ status: 'error', checkedAt: NOW - 1000 }), true);
});

test('it leaves a download and a ready update alone (#206)', () => {
  for (const status of ['checking', 'downloading', 'downloaded']) assert.equal(opened({ status, checkedAt: 0 }), false);
  assert.equal(opened({ status: 'error', failedDownload: true, checkedAt: 0 }), false);
});
