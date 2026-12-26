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

// Test every pressure step. Do not assume there is only one sign transition.
export function threshold(rows) {
  const sweeps = new Map()
  for (const row of rows) {
    const {x, y, trim, hold} = row.raw
    const id = [x, y, hold, row.seed]
    const i = -trim * 50
    if (![...id, i].every(Number.isFinite) || i < 0 || i > 50 ||
        Math.abs(i - Math.round(i)) > 1e-10) throw Error('Invalid pressure series')
    const key = id.join()
    if (!sweeps.has(key)) sweeps.set(key, new Map())
    const series = sweeps.get(key)
    if (series.has(Math.round(i))) throw Error('Duplicate pressure')
    series.set(Math.round(i), phases(row).exit)
  }
  if (!sweeps.size) throw Error('Empty data')
  const counts = {series: sweeps.size, missing: 0, never: 0, multiple: 0,
    startsNegative: 0, brackets: {}}
  for (const sweep of sweeps.values()) {
    const values = Array.from({length: 51}, (_, i) => sweep.get(i))
    if (values.some(v => v == null)) { counts.missing++; continue }
    let changes = 0
    for (let i = 1; i <= 50; ++i)
      if ((values[i] < 0) !== (values[i - 1] < 0)) changes++
    if (values[0] < 0) counts.startsNegative++
    else if (!changes) counts.never++
    else if (changes > 1) counts.multiple++
    else {
      const first = values.findIndex(v => v < 0)
      const range = [(first - 1) / 50, first / 50].join('..')
      counts.brackets[range] = (counts.brackets[range] ?? 0) + 1
    }
  }
  return counts
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const rows = readFileSync(process.argv[2], 'utf8').trim().split('\n').map(line => JSON.parse(line))
  if (process.argv[3] === '--floor') {
    for (const [id, row] of rows.entries()) {
      const hit = row.events.findIndex(e => e.kind === 'paddle' && e.side === 1)
      if (hit < 0 || row.events[hit + 1]?.kind !== 'floor') continue
      const e = row.events[hit]
      const c = row.crossing
      if (!c || !e.bracket) throw Error('Missing descending bracket at row ' + id)
      const {x, y, z, vx, vy, vz, wx, wy, wz} = e.bracket.after
      console.log(id, 'floor', row.events[hit+1].tick - e.tick, x, y, z, vx, vy, vz,
        wx, wy, wz, c.tick - e.tick, ...c.from, ...c.to)
    }
  } else console.log(JSON.stringify(process.argv[3] === '--pressure' ? threshold(rows) : report(rows), null, 2))
}
