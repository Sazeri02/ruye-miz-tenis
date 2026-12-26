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
  return { total: trials.length, outcomes, contact: intervals(contact), clean: intervals(clean) }
}
