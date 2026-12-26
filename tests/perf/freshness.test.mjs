import { test, expect } from 'vitest';
import { freshness } from './freshness.mjs';

test('trailing starvation survives healthy completed intervals and resets only on a fresh submit', () => {
  const f = freshness();
  for (let i = 0; i <= 100; ++i) f.sample(i * 16, i * 4, Math.min(i, 90) * 4);
  expect(f.report()).toEqual({
    changes: 90, staleUpdates: 10, maxAgeMs: 160, maxBehindTicks: 40, trailingTicks: 40, trailingMs: 160,
  });
  f.sample(1616, 404, 404);
  expect(f.report()).toMatchObject({ maxAgeMs: 160, trailingMs: 0, trailingTicks: 0 });
});

test('ignores repeated fresh ticks but refuses missing markers, future frames and rollbacks', () => {
  const f = freshness();
  expect(f.report()).toBeNull();
  f.sample(0, 1, 1);
  f.sample(40, 1, 1);
  f.sample(50, 2, 1);
  expect(f.report()).toMatchObject({ maxAgeMs: 10, staleUpdates: 1 });
  for (const observation of [[60, 2, NaN], [60, 2, 3], [60, 2, 0], [60, 1, 1], [49, 2, 2]]) {
    expect(() => f.sample(...observation)).toThrow('timeline');
  }
});
