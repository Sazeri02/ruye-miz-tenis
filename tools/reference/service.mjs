// Use the production WASM packet, with no access to hidden AI decisions.
import { resolve } from 'node:path'
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

export function* commands() {
  // Equivalent to taps and 180/360 ms holds. Use one digital aim axis at a time.
  for (const hold of [0, 180, 360]) {
    for (const [aimX, aimZ] of [[0, 0], [-.88, 0], [.88, 0], [0, -.88], [0, .88]]) {
      const base = .28 + .72 * hold / 360
      const power = .76 * (base - aimZ * .25 * (aimZ < 0 ? 1 - base : base))
      for (const spin of [-1, 0, 1]) yield { hold, aimX, aimZ, power, spin }
    }
  }
}

export function classify(events) {
  const first = events.findIndex(e => e.kind === 'paddle')
  if (first < 0 || events[first].side !== 0) throw Error('Missing near-side service')
  const flight = events.slice(first + 1)
  const required = flight.filter(e => e.kind !== 'net')
  if (required.some(e => e.kind === 'let')) return 'let'
  if (required[0]?.kind !== 'table' || required[0].side !== 0 ||
      required[1]?.kind !== 'table' || required[1].side !== 1) return 'serve_miss'
  if (required[2]?.kind !== 'paddle' || required[2].side !== 1) return 'no_reception'
  if (required[3]?.kind === 'paddle') return 'blade_before_landing'
  if (required[3]?.kind === 'table') return required[3].side === 0 ? 'landed' : 'own_half'
  if (required[3]?.kind === 'floor') return 'return_miss'
  return 'other'
}

// Right-handed frame, +Y up. Positive is the topspin component that
// deflects the ball downward through the solver's omega cross velocity.
export function topspin(vx, vz, wx, wz) {
  const horizontal = Math.hypot(vx, vz)
  return horizontal > 1e-8 ? (wx * vz - wz * vx) / horizontal : null
}

function flight(packet) {
  const [x, y, z] = packet.slice(9, 12)
  const [vx, vy, vz, wx, wy, wz] = packet.slice(12, 18)
  return { x, y, z, vx, vy, vz, wx, wy, wz, top: topspin(vx, vz, wx, wz) }
}

function median(values) {
  if (!values.length || !values.every(Number.isFinite)) return null
  values.sort((a, b) => a - b)
  const mid = Math.floor(values.length / 2)
  return (values[mid] + values[values.length - mid - 1]) / 2
}

function reception(row) {
  return row.events.find(e => e.kind === 'paddle' && e.side === 1)
}

export function summary(rows) {
  const outcome = {}
  const angles = [], depths = [], heights = [], exits = [], incoming = []
  let netFirst = 0
  for (const row of rows) {
    outcome[row.outcome] = (outcome[row.outcome] ?? 0) + 1
    const serve = row.events.find(e => e.kind === 'paddle' && e.side === 0)
    if (serve?.bracket) exits.push(serve.bracket.after.top)
    const bounce = row.events.find(e => e.kind === 'table' && e.side === 1)
    const hit = reception(row)
    if (!hit) continue
    if (bounce && bounce.tick < hit.tick) depths.push(bounce.z)
    heights.push(hit.y)
    if (row.events[row.events.indexOf(hit)+1]?.kind === 'net') netFirst++
    if (!hit.bracket) continue
    const { vx, vy, vz } = hit.bracket.after
    angles.push(Math.atan2(vy, Math.hypot(vx, vz)) * 180 / Math.PI)
    incoming.push(hit.bracket.before.top)
  }
  return {
    trials: rows.length, receptions: heights.length, bracketed: angles.length,
    outcome, netFirst, medians: {
      farBounceZ: median(depths), contactY: median(heights),
      returnElevationDeg: median(angles), serveTop: median(exits), incomingTop: median(incoming),
    },
  }
}

export function run(wasm, seed, input, releaseTick = 29, sample) {
  const kinds = ['paddle', 'table', 'net', 'floor', 'serve', 'point', 'let', 'game', 'match']
  const reset = wasm._tt_reset(seed) / 8
  let previous = wasm.HEAPF64.slice(reset, reset + 18)
  const events = []
  for (let tick = 1; tick <= 1200; tick++) {
    const serve = tick === releaseTick
    const offset = wasm._tt_step(0, 0, serve ? input.aimX : 0, serve ? input.aimZ : 0,
      serve ? input.power : 0, serve ? input.spin : 0, 0, +serve) / 8
    const f = wasm.HEAPF64.subarray(offset, offset + 39 + 16 * 7)
    if (f[0] !== 1 || f[1] !== 240 || f[2] !== tick || !Number.isInteger(f[38]) ||
        f[38] < 0 || f[38] > 16) throw Error('Invalid simulation frame')
    for (let i = 0; i < f[38]; ++i) {
      const [at, code, side, x, y, z, speed] = f.slice(39 + 7*i, 46 + 7*i)
      if (tick !== at || !kinds[code]) throw Error('Invalid event')
      // These bracket the entire tick. Several contacts can share a tick.
      const bracket = f[38] === 1 ? { before: flight(previous), after: flight(f) } : null
      events.push({ tick, kind: kinds[code], side, x, y, z, speed, bracket })
    }
    if (sample) sample(tick, previous, f, events)
    previous.set(f.subarray(0, 18))
    if (events.some(e => e.kind === 'point' || e.kind === 'let')) {
      return { seed, ...input, outcome: classify(events), events }
    }
  }
  throw Error('No result within five seconds. Check the engine and opponent build')
}

export function verifyEvents(expected, observed) {
  let maxError = 0
  if (observed.length < expected.length || !expected.length) throw Error('Incomplete point')
  for (const [i, event] of expected.entries()) {
    const actual = observed[i]
    if (actual.tick !== event.tick || actual.kind !== event.kind || actual.side !== event.side) {
      throw Error('Browser event differs at index ' + i)
    }
    const [x, y, z] = actual.point
    const error = Math.hypot(x - event.x, y - event.y, z - event.z)
    if (!(error <= 1e-8)) throw Error('Browser position differs at index ' + i)
    maxError = Math.max(maxError, error)
  }
  return { events: expected.length, maxError }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const { default: init } = await import(pathToFileURL(resolve('dist/wasm/studio.mjs')).href)
  const wasm = await init()
  if (process.argv[2] === '--verify') {
    const trace = JSON.parse(readFileSync(process.argv[3], 'utf8'))
    const [command] = trace.commands
    if (trace.commands.length !== 1 || trace.events[0]?.kind !== 'serve' ||
        trace.events[0]?.tick !== command.at + 1 ||
        ![command.aimX, command.aimZ, command.power, command.spin].every(Number.isFinite)) {
      throw Error('Expected one stationary near-side serve without a swing')
    }
    const point = run(wasm, 0, command, command.at + 1)
    console.log(JSON.stringify({ outcome: point.outcome, ...verifyEvents(point.events, trace.events) }))
    process.exit(0)
  }
  const samples = []
  for (const input of commands()) {
    for (let seed = 0; seed < 16; seed += 2) samples.push(run(wasm, seed, input))
  }
  // StudioEvent.position is the rubber contact point. The sphere centre is separate.
  const low = r => reception(r)?.y <= .76 + .1525 + .02
  if (process.argv.includes('--contact')) {
    for (const [index, row] of samples.entries()) {
      const hit = reception(row)
      if (!hit?.bracket) continue
      const {x, y, z, vx, vy, vz, wx, wy, wz} = hit.bracket.after
      console.log(index, row.seed, row.aimX, row.aimZ, row.power, row.spin, hit.tick,
        hit.x, hit.y, hit.z, x, y, z, vx, vy, vz, wx, wy, wz)
    }
  } else if (process.argv.includes('--launch')) {
    for (const [index, row] of samples.entries()) {
      const hit = reception(row)
      if (!hit?.bracket) continue
      const next = row.events[row.events.indexOf(hit) + 1]
      if (!next || !['table', 'net', 'floor'].includes(next.kind)) continue
      const {x, y, z, vx, vy, vz, wx, wy, wz} = hit.bracket.after
      const kind = next.kind === 'table' ? (next.side ? 'own' : 'landed') : next.kind
      console.log(index, kind, next.tick - hit.tick, x, y, z, vx, vy, vz, wx, wy, wz)
    }
  } else if (process.argv.includes('--summary')) {
    const report = { all: summary(samples), low: summary(samples.filter(low)) }
    for (const z of [.88, 0, -.88]) {
      const group = samples.filter(r => r.aimZ === z)
      report['aimZ=' + z] = summary(group)
      report['low,aimZ=' + z] = summary(group.filter(low))
    }
    for (const spin of [-1, 0, 1]) report['spin=' + spin] = summary(samples.filter(r => r.spin === spin))
    console.log(JSON.stringify(report, null, 2))
  } else console.log(JSON.stringify(samples))
}
