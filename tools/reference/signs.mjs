// Group physical event brackets by raw trigger pressure, not by a preset shot label.
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { classify } from './service.mjs'

function bracket(events, kind, side, phase) {
  const e = events.find(event => event.kind === kind && event.side === side)
  const top = e?.bracket?.[phase]?.top
  if (top === undefined || top === null) return null
  if (!Number.isFinite(top)) throw Error('Invalid rotation')
  return top
}

export function phases(row) {
  const events = row.events
  const outcome = classify(events)
  if (outcome !== row.outcome) throw Error('Inconsistent result')
  const valid = !['let', 'serve_miss'].includes(outcome)
  const received = valid && outcome !== 'no_reception'
  return {
    exit: bracket(events, 'paddle', 0, 'after'),
    near: valid ? bracket(events, 'table', 0, 'after') : null,
    far: valid ? bracket(events, 'table', 1, 'after') : null,
    approach: received ? bracket(events, 'paddle', 1, 'before') : null,
    reply: received ? bracket(events, 'paddle', 1, 'after') : null,
  }
}

function distribution(values) {
  const a = values.filter(x => x !== null).sort((x, y) => x - y)
  const middle = Math.floor(a.length / 2)
  const median = a.length ? (a[middle] + a[a.length - 1 - middle]) / 2 : null
  return { n: a.length, negative: a.filter(x => x < 0).length, zero: a.filter(x => !x).length, median }
}

export function report(rows) {
  const seen = new Set()
  const groups = new Map()
  for (const row of rows) {
    const {x, y, trim, hold} = row.raw
    const key = [x, y, trim, hold, row.seed]
    if (!key.every(Number.isFinite) || seen.has(key.join())) throw Error('Invalid or duplicate input')
    seen.add(key.join())
    if (!groups.has(trim)) groups.set(trim, [])
    groups.get(trim).push(phases(row))
  }
  if (!seen.size) throw Error('Empty data')
  return Array.from(groups, ([trim, samples]) => {
    const pairs = samples.filter(r => r.exit !== null && r.near !== null)
    const change = pairs.filter(r => r.exit < 0 && r.near > 0)
    const summary = Object.fromEntries(Object.keys(samples[0]).map(k =>
      [k, distribution(samples.map(r => r[k]))]))
    return {trim, trials: samples.length, pairs: pairs.length, reversedToTop: change.length, ...summary}
  }).sort((a,b) => a.trim - b.trim)
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const rows = readFileSync(process.argv[2], 'utf8').trim().split('\n').map(line => JSON.parse(line))
  console.log(JSON.stringify(report(rows), null, 2))
}
