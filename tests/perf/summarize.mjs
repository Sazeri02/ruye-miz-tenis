/** Changes are observations only. JIT warmup and caches can grow without leaks. */
export function summarize(history) {
  if (history.length < 2) throw new RangeError('At least two completed rounds required');
  const changes = {};
  for (const name of ['nodes', 'jsEventListeners', 'usedSize', 'backingStorageSize', 'meshes', 'bytes', 'textures']) {
    const values = history.map(row => row[name]);
    if (!values.every(Number.isFinite)) {
      changes[name] = null;
      continue;
    }
    changes[name] = {
      first: values[0], last: values.at(-1), delta: values.at(-1) - values[0],
      range: Math.max(...values) - Math.min(...values),
      increases: values.filter((v, i) => i && v > values[i - 1]).length,
    };
  }
  const inputs = {};
  for (const device of new Set(history.map(row => row.device))) {
    const trials = history.filter(row => row.device === device);
    const accepted = trials.filter(row => row.delivered === 1);
    const times = accepted.map(row => row.latencyMs);
    inputs[device] = {
      attempts: trials.length, accepted: accepted.length,
      misses: trials.filter(row => row.delivered === 0).length,
      duplicates: trials.filter(row => row.delivered > 1).length,
      maxMs: times.length && times.every(Number.isFinite) ? Math.max(...times) : null,
    };
  }
  return { inputs, changes };
}
