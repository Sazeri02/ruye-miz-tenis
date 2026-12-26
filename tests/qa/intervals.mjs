import assert from 'node:assert/strict'

// Compact consecutive ticks only. A gap is a failed input, never credit it.
export function intervals(values) {
  const result = []
  for (const value of values) {
    assert.ok(Number.isSafeInteger(value) && value > 0, 'invalid edge tick')
    const last = result.at(-1)
    assert.ok(!last || value > last[1], 'repeated or unordered edge')
    if (last && last[1] + 1 === value) last[1] = value
    else result.push([value, value])
  }
  return result
}

export function summary(trials) {
  assert.ok(trials.length, 'empty sweep')
  for (const [i, t] of trials.entries()) {
    assert.equal(t.edge, trials[0].edge + i, 'non-contiguous sweep')
    if (t.hit) assert.ok(t.hit >= t.edge && t.result, 'unresolved contact')
    else assert.equal(t.result, null, 'outcome without human contact')
  }
  const contact = trials.filter(t => t.hit).map(t => t.edge)
  const clean = trials.filter(t => t.result === 'clean').map(t => t.edge)
  const outcomes = {}
  for (const t of trials) {
    const k = t.result ?? 'miss'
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
