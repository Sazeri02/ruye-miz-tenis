// Attribute each sample once to the closest department frame on the stack.
// Native waits, gaps and machinery outside the scene remain separate.
export function attribution(profile, samples, elapsed, warmup = 0) {
  if (!Number.isSafeInteger(samples) || samples < 1 || !profile.samples?.length ||
      profile.samples.length !== profile.timeDeltas?.length || !(elapsed > 0))
    throw Error('Incomplete CPU profile');
  const intervalMs = (profile.endTime - profile.startTime) / 1000 - warmup;
  if (!Number.isFinite(warmup) || warmup < 0) throw Error('Invalid profile warmup');
  if (!Number.isFinite(intervalMs) || intervalMs <= 0) throw Error('Invalid CPU timestamps');
  const nodes = new Map(profile.nodes.map(n => [n.id, n]));
  const parents = new Map();
  for (const n of profile.nodes) for (const c of n.children ?? []) parents.set(c, n.id);
  const totals = new Map();
  const hot = new Map();
  const add = (m, key, ms) => m.set(key, (m.get(key) ?? 0) + ms);
  let elapsedMs = 0;
  let included = 0;
  for (let i = 0; i < profile.samples.length; i++) {
    let id = profile.samples[i];
    const delta = profile.timeDeltas[i] / 1000;
    if (!Number.isFinite(delta)) throw Error('Missing sampling interval');
    const start = elapsedMs;
    elapsedMs += delta;
    const ms = Math.min(elapsedMs, warmup + elapsed) - Math.max(start, warmup);
    if (ms <= 0) continue;
    included++;
    // Do not charge a long sampling interruption to a single function.
    if (delta > 2) {
      add(totals, 'sampling gaps', ms);
      continue;
    }
    const leaf = nodes.get(id).callFrame;
    let category = leaf.functionName.startsWith('(') ? leaf.functionName : 'shared';
    let owner;
    let depth = 0;
    while (id != null) {
      if (++depth > nodes.size) throw Error('Cyclic sampling tree');
      const f = nodes.get(id).callFrame;
      const path = /\/src\/(\w+)\/([^?]+)/.exec(f.url);
      if (path) {
        category = path[1];
        owner = path[2] + '/' + f.functionName;
        break;
      }
      id = parents.get(id);
    }
    add(totals, category, ms);
    if (['arena','cloth','characters','animation'].includes(category)) add(hot, category + '/' + owner, ms);
  }
  const top = m => Object.fromEntries([...m.entries()].sort((a,b) => b[1]-a[1]).slice(0,18)
    .map(([name, ms]) => [name, Math.round(ms * 100 / samples) / 100]));
  return {
    samples: included, intervalMs, boundaryErrorMs: intervalMs - elapsed,
    sampledMsPerCallback: top(totals), dynamic: top(hot),
  };
}
