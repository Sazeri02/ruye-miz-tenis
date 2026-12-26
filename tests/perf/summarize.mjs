/** Changes are observations only. JIT warmup and caches can grow without leaks. */
export function summarize(history, warmup = 0) {
  if (!Number.isInteger(warmup) || warmup < 0 || history.length - warmup < 2) {
    throw new RangeError('Need two or more post-warm-up observations');
  }
  const steady = history.slice(warmup);
  const changes = {};
  for (const name of ['nodes', 'jsEventListeners', 'usedSize', 'backingStorageSize', 'meshes', 'bytes', 'textures']) {
    const values = steady.map(row => row[name]);
    if (!values.every(Number.isFinite)) {
      changes[name] = null;
      continue;
    }
    // Theil-Sen median pairwise slope, robust to one-off collection or compilation spikes.
    const slopes = [];
    for (let i = 1; i < values.length; i++) {
      for (let j = 0; j < i; j++) slopes.push((values[i] - values[j]) / (i - j));
    }
    slopes.sort((a, b) => a - b);
    const mid = Math.floor(slopes.length / 2);
    const slope = slopes.length % 2 ? slopes[mid] : (slopes[mid - 1] + slopes[mid]) / 2;
    changes[name] = {
      perRound: slope,
      first: values[0], last: values.at(-1), delta: values.at(-1) - values[0],
      range: Math.max(...values) - Math.min(...values),
      increases: values.filter((v, i) => i && v > values[i - 1]).length,
    };
  }
  const inputs = {};
  const submissions = {};
  for (const device of new Set(history.map(row => row.device))) {
    const trials = history.filter(row => row.device === device);
    const accepted = trials.filter(row => row.delivered === 1);
    const times = accepted.map(row => row.latencyMs);
    const valid = accepted.filter(r =>
      Number.isFinite(r.latencyMs) && r.latencyMs >= 0 &&
      Number.isFinite(r.submissionMs) && r.submissionMs >= r.latencyMs &&
      Number.isFinite(r.engineToSubmissionMs) && r.engineToSubmissionMs >= 0 &&
      Math.abs(r.latencyMs + r.engineToSubmissionMs - r.submissionMs) < 1e-5 &&
      Number.isSafeInteger(r.extraTicks) && r.extraTicks >= 0);
    const maximum = k => valid.length ? Math.max(...valid.map(r => r[k])) : null;
    submissions[device] = {
      observed: valid.length, invalid: accepted.length - valid.length,
      maxMs: maximum('submissionMs'), maxAfterEngineMs: maximum('engineToSubmissionMs'),
      maxExtraTicks: maximum('extraTicks'),
    };
    inputs[device] = {
      attempts: trials.length, accepted: accepted.length,
      misses: trials.filter(row => row.delivered === 0).length,
      duplicates: trials.filter(row => row.delivered > 1).length,
      maxMs: times.length && times.every(Number.isFinite) ? Math.max(...times) : null,
    };
  }
  return { inputs, submissions, changes, warmup, measuredRounds: steady.length };
}
