// Compact consecutive ticks only. A gap is a failed input, never credit it.
export function intervals(values) {
  const result = []
  for (const value of values) {
    const last = result.at(-1)
    if (last && last[1] + 1 === value) last[1] = value
    else result.push([value, value])
  }
  return result
}

export function summary(trials) {
  const contact = trials.filter(t => t.hit).map(t => t.edge)
  const clean = trials.filter(t => t.result === 'clean').map(t => t.edge)
  const outcomes = {}
  for (const t of trials) {
    const k = t.result ?? (t.hit ? 'noSurface' : 'miss')
    outcomes[k] = (outcomes[k] ?? 0) + 1
  }
  const windows = intervals(clean)
  const longest = Math.max(0, ...windows.map(([a, b]) => b - a + 1))
  const sampling = Object.fromEntries([30, 60, 120].map(hz => [hz, coverage(windows, 240 / hz)]))
  return { total: trials.length, outcomes, contact: intervals(contact), clean: windows, longest, sampling }
}

// If releases are sampled once per frame, does each possible fixed tick
// offset have a clean option? This is a sampling diagnostic. The real app
// can queue edges and its simulation clock can diverge from display time.
export function coverage(ranges, cadence) {
  const offsets = new Set()
  for (const [first, last] of ranges) {
    for (let t = first; t <= last; ++t) offsets.add(t % cadence)
  }
  return { reached: offsets.size, offsets: cadence }
}
