import { test, expect } from 'vitest';
import { tickProgress } from '../../src/perf';

test('fractional boundaries allow either initial phase, even at high refresh', () => {
  expect(tickProgress(0, 0, 16.667, 4)?.minMissing).toBe(0);
  expect(tickProgress(0, 0, 16.667, 5)?.minMissing).toBe(0);
  expect(tickProgress(1, 0, 4, 0)?.minMissing).toBe(0);
});

test('reports sustained lag under capped stepping without changing the engine', () => {
  expect(tickProgress(150, 100, 1150, 180)).toEqual({
    wallMs: 1000, simulatedMs: 80 * 1000 / 240, observed: 80, minMissing: 160, maxMissing: 160,
  });
  const r = tickProgress(0, 15, 200.1, 31);
  expect([r?.minMissing, r?.maxMissing]).toEqual([32, 33]);
});

test('rejects resets and inconsistent timestamps', () => {
  expect(tickProgress(100, 5, 101, 4)).toBeNull();
  expect(tickProgress(99, 0, 99, 0)).toBeNull();
  expect(tickProgress(0, 2, 2, 4)).toBeNull();
  expect(tickProgress(0, NaN, 2, 0)).toBeNull();
});
