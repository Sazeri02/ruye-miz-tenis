import { budgets, type Target } from '../../src/perf';

interface Evidence {
  freshness: { maxAgeMs: number } | null;
  submitted: { p95: number } | null;
  simulation: { p95: number } | null;
  calls: { p95: number } | null;
  triangles: { p95: number } | null;
  progress: { minMissing: number } | null;
}

/** Only checks metrics observable through the current app hooks. */
export function assess(target: Target, capture: Evidence) {
  const limits = budgets[target];
  const compare = (value: number | undefined, limit: number) => ({
    value: value ?? null, limit,
    pass: value == null || !Number.isFinite(value) || value < 0 ? null : value <= limit,
  });
  const checks = {
    // Three target periods of visible simulation advancing without a new picture.
    staleFrameMs: compare(capture.freshness?.maxAgeMs, 3000 / limits.fps),
    p95IntervalMs: compare(capture.submitted?.p95, 1100 / limits.fps),
    p95SimulationMs: compare(capture.simulation?.p95 || undefined, limits.simulationMs),
    p95Calls: compare(capture.calls?.p95, limits.calls),
    p95Triangles: compare(capture.triangles?.p95, limits.triangles),
    minMissingTicks: compare(capture.progress?.minMissing, 0),
  };
  const failed = Object.entries(checks).filter(([, c]) => c.pass === false).map(([k]) => k);
  const unresolved = Object.entries(checks).filter(([, c]) => c.pass === null).map(([k]) => k);
  return {
    target, checks, failed, unresolved,
    status: failed.length ? 'over-budget' : unresolved.length ? 'incomplete' : 'within-measured-budgets',
    excluded: ['whole callback CPU time', 'GPU time'],
  };
}
