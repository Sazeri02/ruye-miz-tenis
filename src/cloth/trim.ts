/**
 * Piping is a folded stack of fabric. Its millimetre-wide sections should
 * travel together even when one contact point brushes the skin. Collect
 * short connected runs, ignoring densely sampled regions of ordinary cloth.
 */
export function trimConstraint(cut: Float64Array, edges: Float32Array, boundary: Uint8Array, fit: Float32Array,
  normals: Float32Array, clearance: Float32Array, weight: Float32Array, travel: number) {
  const parent = Uint32Array.from(weight, (_, i) => i)
  function root(i: number) {
    while (i !== parent[i]) {
      parent[i] = parent[parent[i]]
      i = parent[i]
    }
    return i
  }
  for (let e = 0; e < edges.length; e += 5) {
    const a = edges[e], b = edges[e+1]
    const distance = cut[e/5]
    // Bottom hems vary slightly in width around a curved cut. Keep
    // them continuous even where the outer and inner rows fan apart.
    const outer = boundary[a/3] !== boundary[b/3]
    if (distance < (outer ? 0.008 : 0.005)) parent[root(a/3)] = root(b/3)
  }
  const sets = new Map<number, number[]>()
  for (let j = 0; j < parent.length; j++) {
    const key = root(j)
    // Only allocate groups for non-trivial welds. A root can be
    // visited after its children, so insert it on first discovery.
    if (key === j) continue
    let set = sets.get(key)
    if (!set) sets.set(key, set = [3*key])
    set.push(3*j)
  }
  const runs = [...sets.values()].filter(s => s.length <= 8 &&
    s.some(i => weight[i/3] > 0))
  // A hem may turn back inside the cuff. Look for a directly connected
  // open edge and keep that return sewn to the closest trim cross-section.
  const owner = new Map<number, number[]>()
  for (const run of runs) for (const i of run) owner.set(i, run)
  const closest = new Map<number, { run: number[], distance: number }>()
  for (let e = 0; e < edges.length; e += 5) {
    let a = edges[e], b = edges[e+1]
    if (!owner.has(a)) [a,b] = [b,a]
    const run = owner.get(a)
    if (!run || !boundary[b/3] || owner.has(b)) continue
    const distance = cut[e/5]
    if (distance < (closest.get(b)?.distance ?? 0.023)) closest.set(b, { run, distance })
  }
  for (const [i, { run }] of closest) run.push(i)
  return function constrain(x: Float32Array) {
    for (const run of runs) {
      let dx = 0, dy = 0, dz = 0
      let reach = travel
      for (const i of run) {
        dx += x[i]-fit[i]
        dy += x[i+1]-fit[i+1]
        dz += x[i+2]-fit[i+2]
        reach = Math.min(reach, weight[i/3]*travel)
      }
      dx /= run.length
      dy /= run.length
      dz /= run.length
      const length = Math.sqrt(dx*dx + dy*dy + dz*dz)
      if (!length) continue
      let scale = Math.min(1, reach/length)
      // Every contact plane contains the fitted origin. Shorten the
      // shared translation until all layers satisfy their own clearance.
      for (const i of run) {
        const inward = -(dx*normals[i] + dy*normals[i+1] + dz*normals[i+2])
        if (inward*scale > clearance[i/3]) scale = clearance[i/3]/inward
      }
      for (const i of run) {
        x[i] = fit[i] + dx*scale
        x[i+1] = fit[i+1] + dy*scale
        x[i+2] = fit[i+2] + dz*scale
      }
    }
  }
}
