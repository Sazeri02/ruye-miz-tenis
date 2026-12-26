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
  assert.deepEqual(report.changes.nodes, { first: 100, last: 100, delta: 0, range: 5, increases: 1, perRound: 0 });
  assert.equal(report.changes.textures, null);
});

test('the retention estimate excludes startup and resists one large spike', () => {
  const data = [0, 100, 101, 800, 103, 104, 105].map(nodes => ({
    nodes, device: 'keyboard', delivered: 1, latencyMs: 7,
  }));
  const r = summarize(data, 1);
  assert.equal(r.changes.nodes.delta, 5);
  assert.equal(r.changes.nodes.perRound, 1);
  assert.equal(r.inputs.keyboard.accepted, 7);
  assert.equal(r.measuredRounds, 6);
  assert.throws(() => summarize(data, 6), RangeError);
});

test('detects missing, inconsistent and stale submissions independently from engine delivery', () => {
  const row = { device: 'pad', delivered: 1, latencyMs: 9, submissionMs: 17, engineToSubmissionMs: 8, extraTicks: 3 };
  const r = summarize([
    row, { ...row, latencyMs: -1 }, { ...row, submissionMs: null },
    { ...row, engineToSubmissionMs: 17 }, { ...row, extraTicks: -1 },
    { ...row, delivered: 0 },
  ]);
  assert.equal(r.inputs.pad.accepted, 5);
  assert.deepEqual(r.submissions.pad, {
    observed: 1, invalid: 4, maxMs: 17, maxAfterEngineMs: 8, maxExtraTicks: 3,
  });
});
