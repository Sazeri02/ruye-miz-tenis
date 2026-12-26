import { test } from 'vitest';
import assert from 'node:assert/strict';
import { summarize } from './summarize.mjs';

test('a dropped command and a duplicate cannot cancel one another in input totals', () => {
  const report = summarize([
    { device: 'pad', delivered: 0, latencyMs: null, nodes: 100 },
    { device: 'pad', delivered: 2, latencyMs: 40, nodes: 105 },
    { device: 'keyboard', delivered: 1, latencyMs: 20, nodes: 100 },
  ]);
  assert.deepEqual(report.inputs.pad, { attempts: 2, accepted: 0, misses: 1, duplicates: 1, maxMs: null });
  assert.equal(report.inputs.keyboard.maxMs, 20);
  assert.deepEqual(report.changes.nodes, { first: 100, last: 100, delta: 0, range: 5, increases: 1 });
  assert.equal(report.changes.textures, null);
});
