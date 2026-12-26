import { expect, test } from 'vitest';
import { assess } from './verdict';

const capture = {
  freshness: { maxAgeMs: 0 },
  submitted: { p95: 1000 / 30 }, calls: { p95: 91 }, triangles: { p95: 250000 },
  simulation: { p95: 1 }, progress: { minMissing: 0 },
};

test('selects thresholds explicitly and does not imply unobserved hardware coverage', () => {
  expect(assess('desktop', capture).failed).toEqual(['p95IntervalMs']);
  expect(assess('mobile', capture).failed).toEqual(['p95Calls']);
  const verdict = assess('mobile', { ...capture, calls: { p95: 90 } });
  expect(verdict.status).toBe('within-measured-budgets');
  expect(verdict.excluded).toContain('GPU time');
});

test('does not pass unavailable timings or slow simulation progression', () => {
  const trace = { ...capture, submitted: { p95: 16 }, simulation: { p95: 0 } };
  expect(assess('desktop', trace).status).toBe('incomplete');
  const verdict = assess('desktop', { ...trace, progress: { minMissing: 1 } });
  expect(verdict.failed).toEqual(['minMissingTicks']);
  expect(verdict.unresolved).toEqual(['p95SimulationMs']);
  expect(verdict.status).toBe('over-budget');
});


test('a stalled presentation fails even if completed frames all met their deadlines', () => {
  const trace = { ...capture, submitted: { p95: 16 }, freshness: { maxAgeMs: 105 } };
  expect(assess('desktop', trace).failed).toEqual(['staleFrameMs']);
  expect(assess('desktop', { ...trace, freshness: null }).status).toBe('incomplete');
});
