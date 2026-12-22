import test from 'node:test';
import assert from 'node:assert';
import { summarize, bucketOf, points } from '../src/scoring.js';
test('wides do not count as legal balls', () => {
  const s = summarize([{ runs: 1, extra: 'wide' }, { runs: 4, extra: null }]);
  assert.deepEqual([s.runs, s.overs, s.runRate], [5, '0.1', 30]);
});
test('buckets and points', () => {
  assert.equal(bucketOf(11), '11+');
  assert.deepEqual([points('0-5', '0-5'), points('0-5', '6-10'), points('0-5', '11+')], [10, 3, 0]);
});
